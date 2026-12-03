// Linux-only optional prototype. Build with the official X-Plane SDK 4.4 headers.
#include "XPLMPlugin.h"
#include "XPLMUtilities.h"
#include "XPLMPlanes.h"
#include "XPLMDataAccess.h"
#include "XPLMProcessing.h"
#include "XPLMScenery.h"
#include "XPLMInstance.h"
#include "protocol.hpp"
#include "sha256.hpp"
#include "passenger-model.hpp"
#include <arpa/inet.h>
#include <sys/socket.h>
#include <poll.h>
#include <unistd.h>
#include <dlfcn.h>
#include <atomic>
#include <mutex>
#include <thread>
#include <fstream>
#include <filesystem>
#include <chrono>
#include <cstring>
#include <sys/random.h>
#include <memory>
#include <algorithm>
#include <iomanip>
#include <cerrno>

namespace {
using namespace bmair;
struct Shared {
    Command command;
    PassengerModel model;
    std::vector<PassengerModel> appearances;
    bool hasCommand=false, proof=false, pinned=false;
    std::string nonce, relativePath, fullPath, checkedHash, checkedPath, workerState, workerError;
    uint64_t planeEpoch=0, hashEpoch=0;
    std::string career,mission,status="waiting";
    uint64_t revision=0;
    unsigned rendered=0;
};
Shared shared;
std::mutex mutex;
std::atomic<bool> running{false};
std::thread worker;
std::string pluginRoot,binaryPath,systemRoot;
XPLMFlightLoopID loopId=nullptr;
std::array<XPLMObjectRef,maxVisualSeats> objects{};
std::array<XPLMInstanceRef,maxVisualSeats> instances{};
XPLMDataRef onGround=nullptr,speed=nullptr,paused=nullptr,replay=nullptr,cgX=nullptr,cgZ=nullptr;
uint64_t loadEpoch=0;
bool enabled=false,proofStarted=false;
std::array<bool,maxVisualSeats> loading{},loadFailed{};
std::array<PassengerModel,maxVisualSeats> activeModels{};
std::array<std::string,maxVisualSeats> requestedPaths{};
std::array<uint64_t,maxVisualSeats> generations{};
struct LoadRequest {uint64_t epoch,generation;unsigned seat;};
// XPLMLoadObjectAsync cannot be cancelled. Linux NODELETE keeps a late callback's
// code/static storage valid after plugin stop. SDK objects still release on main.
void* modulePin=nullptr;
void logLine(const std::string& text) { const auto line="[BM Air] "+text+"\n"; XPLMDebugString(line.c_str()); }
void workerError(const char* state, const std::string& message) { std::lock_guard<std::mutex> lock(mutex); shared.workerState=state;shared.workerError=message; }

std::string digest(const std::string& path){
    return sha256File(path);
}
void network(){
    // Network and filesystem work never call the SDK.
    if(!modulePin)modulePin=dlopen(binaryPath.c_str(),RTLD_NOW|RTLD_NOLOAD|RTLD_NODELETE);
    if(!modulePin){const char* error=dlerror();workerError("pin_error",error?error:"dlopen RTLD_NOLOAD failed");}
    std::error_code proofError;
    const bool proof=std::filesystem::exists(std::filesystem::path(pluginRoot)/"proof.mode",proofError);
    {std::lock_guard<std::mutex> lock(mutex);shared.pinned=modulePin!=nullptr;shared.proof=proof;}
    unsigned char randomBytes[16];
    if(getrandom(randomBytes,sizeof(randomBytes),GRND_NONBLOCK)!=sizeof(randomBytes)) { workerError("network_error","nonce: "+std::string(std::strerror(errno)));return; }
    {std::lock_guard<std::mutex> lock(mutex);shared.nonce=hex(std::string(reinterpret_cast<char*>(randomBytes),sizeof(randomBytes)));}
    const int fd=socket(AF_INET,SOCK_DGRAM,0);
    if(fd<0){workerError("network_error","socket: "+std::string(std::strerror(errno)));return;}
    sockaddr_in local{};local.sin_family=AF_INET;local.sin_addr.s_addr=htonl(INADDR_LOOPBACK);local.sin_port=0;
    if(bind(fd,reinterpret_cast<sockaddr*>(&local),sizeof(local))<0){const auto message=std::string(std::strerror(errno));close(fd);workerError("network_error","bind: "+message);return;}
    sockaddr_in backend{};backend.sin_family=AF_INET;backend.sin_addr.s_addr=htonl(INADDR_LOOPBACK);backend.sin_port=htons(39072);
    auto next=std::chrono::steady_clock::now();
    while(running){
        Shared s;{std::lock_guard<std::mutex> lock(mutex);s=shared;}
        if(s.planeEpoch!=s.hashEpoch&&!s.fullPath.empty()){
            const auto hash=digest(s.fullPath);
            const auto models=choosePassengerAppearances(pluginRoot,s.fullPath,aircraftVisualProfile(s.relativePath,hash)!=nullptr);
            std::lock_guard<std::mutex> lock(mutex);
            if(shared.planeEpoch==s.planeEpoch){shared.checkedHash=hash;shared.checkedPath=s.fullPath;shared.model=models.front();shared.appearances=models;shared.hashEpoch=s.planeEpoch;}
        }
        if(std::chrono::steady_clock::now()>=next){
            std::ostringstream out;
            const auto* selected=aircraftVisualProfile(s.relativePath,s.checkedHash);
            out<<"HELLO 1 "<<s.nonce<<' '<<(s.career.empty()?"-":s.career)<<' '<<s.revision<<' '<<hex(s.mission)<<' '<<(selected?selected->id:"-")<<' '<<hex(s.relativePath)<<' '<<(s.checkedHash.empty()?"-":s.checkedHash)<<' '<<s.rendered<<' '<<s.status;
            const auto packet=out.str();sendto(fd,packet.data(),packet.size(),0,reinterpret_cast<sockaddr*>(&backend),sizeof(backend));
            next=std::chrono::steady_clock::now()+std::chrono::milliseconds(500);
        }
        pollfd pfd{fd,POLLIN,0};if(poll(&pfd,1,50)<=0)continue;
        char bytes[2049];sockaddr_in sender{};socklen_t size=sizeof(sender);
        const auto n=recvfrom(fd,bytes,sizeof(bytes),MSG_DONTWAIT,reinterpret_cast<sockaddr*>(&sender),&size);
        if(n<=0||n>2048||sender.sin_addr.s_addr!=htonl(INADDR_LOOPBACK)||sender.sin_port!=htons(39072))continue;
        Command command;if(!parse(std::string(bytes,n),s.nonce,command))continue;
        std::lock_guard<std::mutex> lock(mutex);
        if(shared.hasCommand&&command.career==shared.command.career&&command.profileId==shared.command.profileId){
            if(command.revision<shared.command.revision)continue;
            if(command.revision==shared.command.revision&&!same(command,shared.command))continue;
        }
        shared.command=command;shared.hasCommand=true;
    }
    close(fd);
}
void destroyInstances(){for(auto& i:instances)if(i){XPLMDestroyInstance(i);i=nullptr;}}
void clearSlot(unsigned i){
    ++generations[i];loading[i]=false;loadFailed[i]=false;
    if(instances[i]){XPLMDestroyInstance(instances[i]);instances[i]=nullptr;}
    if(objects[i]){XPLMUnloadObject(objects[i]);objects[i]=nullptr;}
    activeModels[i]={};requestedPaths[i].clear();
}
void clearObjects(){++loadEpoch;for(unsigned i=0;i<maxVisualSeats;++i)clearSlot(i);}
void loaded(XPLMObjectRef loadedObject,void* ref){
    std::unique_ptr<LoadRequest> request(static_cast<LoadRequest*>(ref));const auto i=request->seat;
    if(!enabled||request->epoch!=loadEpoch||request->generation!=generations[i]){if(loadedObject)XPLMUnloadObject(loadedObject);return;}
    auto& model=activeModels[i];
    if(!loadedObject&&model.aircraftNative){
        logLine("modelo "+model.id+" recusado pelo SDK; usando fallback no assento="+std::to_string(i));
        if(!model.fallbackPath.empty())model={model.fallbackPath,true,"variant-load-failed",nativeModelOrigin,"cessna-native",""};
        else model=bundledPassenger(pluginRoot,"native-load-failed");
        loading[i]=true;
        XPLMLoadObjectAsync(model.path.c_str(),loaded,new LoadRequest{loadEpoch,generations[i],i});return;
    }
    loading[i]=false;objects[i]=loadedObject;loadFailed[i]=!loadedObject;
    logLine(loadedObject?"OBJ8 carregado pelo SDK; modelo="+model.id+" assento="+std::to_string(i)+" origem="+model.path+" motivo="+model.reason:"ERRO: SDK nao carregou o modelo "+model.path);
}
void planeChanged(){
    clearObjects();proofStarted=false;
    char file[256]{},path[2048]{};XPLMGetNthAircraftModel(0,file,path);
    std::string full=path,relative=full;
    if(relative.rfind(systemRoot,0)==0)relative.erase(0,systemRoot.size());
    std::lock_guard<std::mutex> lock(mutex);
    shared.fullPath=full;shared.relativePath=relative;shared.checkedHash.clear();shared.checkedPath.clear();shared.planeEpoch++;
    shared.model={};
    shared.appearances.clear();
    shared.hasCommand=false;shared.command=Command{};
    shared.rendered=0;shared.status="checking_aircraft";
}
float update(float,float,int,void*){
    if(!enabled)return 0;
    Shared s;{std::lock_guard<std::mutex> lock(mutex);s=shared;}
    const auto* selected=aircraftVisualProfile(s.relativePath,s.checkedHash);
    const bool compatible=selected&&s.checkedPath==s.fullPath&&s.hashEpoch==s.planeEpoch;
    std::string status="waiting";
    Command cmd=s.command;bool have=s.hasCommand;
    const bool stationary=onGround&&speed&&paused&&replay&&XPLMGetDatai(onGround)==1&&XPLMGetDataf(speed)<1.02888889f&&XPLMGetDatai(paused)==0&&XPLMGetDatai(replay)==0;
    if(s.proof){
        if(compatible&&stationary)proofStarted=true;
        cmd={"proof","PROOF",1,proofStarted?1u:0u,1,true,selected?selected->id:profile};have=true;
    }
    const bool careerConflict=!s.career.empty()&&cmd.career!=s.career&&!stationary;
    const unsigned target=have?visualMask(cmd):s.rendered;
    if(!s.workerState.empty()){status=s.workerState;}
    else if(!compatible||(have&&cmd.profileId!=selected->id)){destroyInstances();status=s.hashEpoch==s.planeEpoch?"incompatible":"checking_aircraft";}
    else if(!s.pinned){destroyInstances();status="pin_error";}
    else if(careerConflict){status="career_change_airborne";}
    else if(!have){status="waiting";}
    else if(target==0&&s.rendered&&cmd.enabled&&!stationary){status="removal_deferred";}
    else if(target==0){destroyInstances();status="confirmed";}
    else {
        bool pending=false,objectError=false,instanceError=false;
        {
            const char* emptyRefs[]={nullptr};
            // Instance-local animation values: keep this person visible inside
            // the cabin, hold the yoke pose neutral and do not follow controls.
            const char* nativeRefs[]={"sim/graphics/view/view_is_external","sim/cockpit2/controls/yoke_pitch_ratio","sim/cockpit2/controls/yoke_roll_ratio","sim/flightmodel/forces/g_nrml","sim/flightmodel/controls/ldruddef",nullptr};
            const float data[]={1.f,0.f,0.f,1.f,0.f};
            for(unsigned i=0;i<maxVisualSeats;i++){
                if(!(target&(1u<<i))){if(instances[i]){XPLMDestroyInstance(instances[i]);instances[i]=nullptr;}continue;}
                const auto desired=s.appearances.empty()?(s.model.path.empty()?bundledPassenger(pluginRoot,"default"):s.model):appearanceForSeat(s.appearances,cmd.career,cmd.mission,i);
                if(requestedPaths[i]!=desired.path){clearSlot(i);activeModels[i]=desired;requestedPaths[i]=desired.path;}
                if(!objects[i]&&!loading[i]&&!loadFailed[i]){
                    loading[i]=true;XPLMLoadObjectAsync(activeModels[i].path.c_str(),loaded,new LoadRequest{loadEpoch,generations[i],i});
                }
                if(!objects[i]){pending=pending||loading[i];objectError=objectError||loadFailed[i];continue;}
                const auto& model=activeModels[i];
                if(!instances[i]){
                    XPLMInstanceObject_t part{};part.object=objects[i];
                    if(model.aircraftNative){part.x=-model.origin.x;part.y=-model.origin.y;part.z=-model.origin.z;}
                    XPLMCreateInstance_t params{};params.structSize=sizeof(params);params.objects=&part;params.objectCount=1;
                    params.datarefs=model.aircraftNative?nativeRefs:emptyRefs;
                    params.coordinateSpace=xplm_CoordSpace_AircraftInterior;params.aircraftIndex=0;
                    instances[i]=XPLMCreateInstanceEx(&params);
                }
                if(!instances[i]){instanceError=true;continue;}
                XPLMDrawInfo_t position{};position.structSize=sizeof(position);
                position.heading=selected->positions[i].heading;
                position.x=selected->positions[i].x-(cgX?XPLMGetDataf(cgX):0.f);
                position.y=selected->positions[i].y-selected->cgY;
                position.z=selected->positions[i].z-selected->cgZ-(cgZ?XPLMGetDataf(cgZ):0.f);
                XPLMInstanceSetPosition(instances[i],&position,data);
            }
        }
        status=objectError?"object_error":instanceError?"instance_error":pending?"loading":"confirmed";
    }
    unsigned rendered=0;for(unsigned i=0;i<maxVisualSeats;i++)if(instances[i])rendered|=1u<<i;
    {std::lock_guard<std::mutex> lock(mutex);shared.rendered=rendered;shared.status=status;
     if(have&&!careerConflict&&compatible&&status=="confirmed"&&rendered==target){shared.career=cmd.career;shared.mission=cmd.mission;shared.revision=cmd.revision;}}
    static std::string lastStatus,lastWorkerError;
    if(status!=lastStatus){logLine("estado="+status+" assentos="+std::to_string(rendered)+" aeronave="+s.relativePath);lastStatus=status;}
    if(!s.workerError.empty()&&s.workerError!=lastWorkerError){logLine("ERRO: "+s.workerError);lastWorkerError=s.workerError;}
    return -1.f;
}
}
PLUGIN_API int XPluginStart(char* name,char* signature,char* description){
    std::strcpy(name,"BM Air Passengers (experimental)");std::strcpy(signature,"local.bmair.passengers.v1");
    std::strcpy(description,"Optional seated passenger OBJ8 proof; no payload writes.");
    int xp=0,sdk=0,host=0;XPLMGetVersions(&xp,&sdk,&host);
    logLine("iniciando; XPlane="+std::to_string(xp)+" SDK="+std::to_string(sdk));
    // XPLMGetVersions returns the SDK version integer, not Log.txt's build ID.
    // The installed 12.4.4-r2 reports 12441, while its build ID is 124419.
    constexpr int minimumXPlaneVersion=12440,minimumSdkVersion=440;
    if(xp<minimumXPlaneVersion||sdk<minimumSdkVersion){logLine("ERRO: requer XPlane 12.4.4 e SDK runtime 4.4 (minimos XPlane="+std::to_string(minimumXPlaneVersion)+" SDK="+std::to_string(minimumSdkVersion)+")");return 0;}
    char path[2048]{},root[2048]{};XPLMGetPluginInfo(XPLMGetMyID(),nullptr,path,nullptr,nullptr);XPLMGetSystemPath(root);
    binaryPath=path;if(std::filesystem::path(binaryPath).is_relative())binaryPath=(std::filesystem::path(root)/binaryPath).string();pluginRoot=std::filesystem::path(binaryPath).parent_path().parent_path().string();systemRoot=root;
    {std::lock_guard<std::mutex> lock(mutex);shared=Shared{};}
    return 1;
}
PLUGIN_API int XPluginEnable(){
    onGround=XPLMFindDataRef("sim/flightmodel/failures/onground_any");speed=XPLMFindDataRef("sim/flightmodel/position/groundspeed");
    paused=XPLMFindDataRef("sim/time/paused");replay=XPLMFindDataRef("sim/time/is_in_replay");
    cgX=XPLMFindDataRef("sim/flightmodel2/misc/cg_offset_x");cgZ=XPLMFindDataRef("sim/flightmodel2/misc/cg_offset_z");
    if(!onGround||!speed||!paused||!replay||!cgX||!cgZ){logLine("ERRO: dataref necessario ausente (solo/velocidade/pausa/replay/CG)");return 0;}
    enabled=true;running=true;planeChanged();
    try { worker=std::thread(network); } catch (...) { enabled=false;running=false;clearObjects();logLine("ERRO: nao foi possivel criar thread local");return 0; }
    XPLMCreateFlightLoop_t params{};params.structSize=sizeof(params);params.phase=xplm_FlightLoop_Phase_AfterFlightModel;params.callbackFunc=update;
    loopId=XPLMCreateFlightLoop(&params);if(!loopId){enabled=false;running=false;if(worker.joinable())worker.join();clearObjects();return 0;}XPLMScheduleFlightLoop(loopId,-1.f,1);return 1;
}
PLUGIN_API void XPluginDisable(){
    enabled=false;running=false;if(worker.joinable())worker.join();
    if(loopId){XPLMDestroyFlightLoop(loopId);loopId=nullptr;}clearObjects();logLine("desativado; instancias e rede encerradas");
}
PLUGIN_API void XPluginStop(){if(enabled)XPluginDisable();}
PLUGIN_API void XPluginReceiveMessage(XPLMPluginID,int message,void* param){
    if(enabled&&message==XPLM_MSG_PLANE_LOADED&&reinterpret_cast<intptr_t>(param)==0)planeChanged();
}
