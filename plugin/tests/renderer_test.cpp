// Production adapter with mocked SDK. No simulator, no proprietary assets.
#include "../src/main.cpp"
#include <cassert>
#include <iostream>
#include <cmath>
#include <map>
#include <set>
namespace {
int created=0,destroyed=0,unloaded=0,xplaneVersion=12441,sdkVersion=440,objectSerial=10;
bool ground=true,deferLoads=false;float velocity=0;
std::vector<XPLMDrawInfo_t> positions;
std::vector<std::string> loadPaths,logs;
std::map<XPLMObjectRef,std::string> objectPaths;
std::map<std::string,bmair::Seat> origins;
std::map<XPLMInstanceRef,bool> nativeInstances;
std::set<std::string> failPaths;
struct Pending {std::string path;void(*callback)(XPLMObjectRef,void*);void* ref;};
std::vector<Pending> pending;
XPLMObjectRef makeObject(const std::string& path){auto object=reinterpret_cast<void*>(intptr_t(++objectSerial));objectPaths[object]=path;return object;}
bool close(float a,float b){return std::fabs(a-b)<1e-6f;}
}
void XPLMDebugString(const char* text){assert(std::string(text).find("[BM Air]")==0);logs.emplace_back(text);}
void XPLMGetVersions(int*a,int*b,int*c){*a=xplaneVersion;*b=sdkVersion;*c=1;}
void XPLMGetPluginInfo(int,char*,char*p,char*,char*){if(p)std::strcpy(p,"/tmp/BMAirPassengers/lin_x64/BMAirPassengers.xpl");}
int XPLMGetMyID(){return 1;}
void XPLMGetSystemPath(char*p){std::strcpy(p,"/tmp/XPlane/");}
void XPLMGetNthAircraftModel(int,char*f,char*p){std::strcpy(f,"Cessna_172SP.acf");std::strcpy(p,"/tmp/XPlane/Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf");}
XPLMDataRef XPLMFindDataRef(const char*n){return reinterpret_cast<void*>(std::strstr(n,"onground")?1:std::strstr(n,"groundspeed")?2:3);}
int XPLMGetDatai(XPLMDataRef r){return r==reinterpret_cast<void*>(1)?ground:0;}
float XPLMGetDataf(XPLMDataRef r){return r==reinterpret_cast<void*>(2)?velocity:0;}
void XPLMLoadObjectAsync(const char* path,void(*callback)(XPLMObjectRef,void*),void*ref){
 loadPaths.emplace_back(path);
 if(deferLoads){pending.push_back({path,callback,ref});return;}
 callback(failPaths.count(path)?nullptr:makeObject(path),ref);
}
void XPLMUnloadObject(XPLMObjectRef){unloaded++;}
XPLMInstanceRef XPLMCreateInstanceEx(const XPLMCreateInstance_t*p){
 assert(p->coordinateSpace==xplm_CoordSpace_AircraftInterior&&p->aircraftIndex==0&&p->objectCount==1&&p->datarefs);
 const auto path=objectPaths.at(p->objects[0].object);
 const bool native=path.find("/assets/seated-passenger.obj")==std::string::npos;
 if(native){
  const char* expected[]={"sim/graphics/view/view_is_external","sim/cockpit2/controls/yoke_pitch_ratio","sim/cockpit2/controls/yoke_roll_ratio","sim/flightmodel/forces/g_nrml","sim/flightmodel/controls/ldruddef"};
  for(unsigned i=0;i<5;++i){assert(std::string(p->datarefs[i])==expected[i]);}
  assert(p->datarefs[5]==nullptr);
  const auto origin=origins.count(path)?origins.at(path):bmair::nativeModelOrigin;
  assert(close(p->objects[0].x,-origin.x)&&close(p->objects[0].y,-origin.y)&&close(p->objects[0].z,-origin.z));
 }else assert(p->datarefs[0]==nullptr&&p->objects[0].x==0&&p->objects[0].y==0&&p->objects[0].z==0);
 auto instance=reinterpret_cast<void*>(intptr_t(100+(++created)));nativeInstances[instance]=native;return instance;
}
void XPLMDestroyInstance(XPLMInstanceRef){destroyed++;}
void XPLMInstanceSetPosition(XPLMInstanceRef instance,const XPLMDrawInfo_t*p,const float*d){
 assert(d);if(nativeInstances.at(instance))assert(d[0]==1&&d[1]==0&&d[2]==0&&d[3]==1&&d[4]==0);positions.push_back(*p);
}
XPLMFlightLoopID XPLMCreateFlightLoop(XPLMCreateFlightLoop_t*){return reinterpret_cast<void*>(1);}
void XPLMScheduleFlightLoop(XPLMFlightLoopID,float,int){}
void XPLMDestroyFlightLoop(XPLMFlightLoopID){}
int main(){
 char name[256]{},signature[256]{},description[256]{};
 assert(XPluginStart(name,signature,description)==1);assert(std::string(signature)=="local.bmair.passengers.v1");XPluginStop();
 xplaneVersion=12439;assert(XPluginStart(name,signature,description)==0);
 xplaneVersion=12440;assert(XPluginStart(name,signature,description)==1);XPluginStop();
 xplaneVersion=12500;assert(XPluginStart(name,signature,description)==1);XPluginStop();
 xplaneVersion=12441;sdkVersion=430;assert(XPluginStart(name,signature,description)==0);
 sdkVersion=440;assert(XPluginStart(name,signature,description)==1);
 enabled=true;onGround=reinterpret_cast<void*>(1);speed=reinterpret_cast<void*>(2);paused=replay=cgX=cgZ=reinterpret_cast<void*>(3);
 shared.relativePath=bmair::aircraft;shared.fullPath="/tmp/plane.acf";shared.checkedPath=shared.fullPath;shared.checkedHash=bmair::acfHash;shared.planeEpoch=shared.hashEpoch=1;shared.pinned=true;
 shared.hasCommand=true;shared.command={"career","CE-001",1,1,1,true};
 update(0,0,0,nullptr);assert(created==1&&shared.status=="confirmed"&&shared.rendered==1&&positions[0].x>0);
 update(0,0,0,nullptr);assert(created==1);
 shared.workerState="network_error";shared.workerError="fixture";update(0,0,0,nullptr);assert(shared.status=="network_error"&&shared.rendered==1);shared.workerState.clear();shared.workerError.clear();
 shared.command={"career","CE-001",2,7,3,true};update(0,0,0,nullptr);assert(created==3&&shared.rendered==7);
 ground=false;shared.command={"career","",3,0,3,true};update(0,0,0,nullptr);assert(shared.rendered==7&&shared.status=="removal_deferred");
 ground=true;update(0,0,0,nullptr);assert(shared.rendered==0&&destroyed==3);
 shared.command={"career","CE-001",4,1,1,true};update(0,0,0,nullptr);assert(shared.rendered==1);
 shared.relativePath="Aircraft/Other.acf";update(0,0,0,nullptr);assert(shared.rendered==0&&shared.status=="incompatible");
 auto* stale=new LoadRequest{loadEpoch,generations[0],0};const int beforeUnload=unloaded;clearObjects();assert(unloaded==beforeUnload+3);
 loaded(makeObject("old"),stale);assert(unloaded==beforeUnload+4);
 enabled=false;loaded(makeObject("disabled"),new LoadRequest{loadEpoch,generations[0],0});assert(unloaded==beforeUnload+5);
 enabled=true;shared.relativePath=bmair::aircraft;
 shared.model={"/tmp/C172/objects/pilot/pilot.obj",true,"fixture",bmair::nativeModelOrigin,"cessna-native",""};
 update(0,0,0,nullptr);assert(activeModels[0].aircraftNative&&shared.status=="confirmed");
 assert(std::any_of(logs.begin(),logs.end(),[](const auto& line){return line.find("modelo=cessna-native")!=std::string::npos;}));
 clearObjects();
 for(unsigned i=0;i<3;++i){
  bmair::Seat origin{float(i)*.1f,float(i)*.2f,float(i)*.3f};const auto path="/tmp/variant-"+std::to_string(i)+".obj";origins[path]=origin;
  shared.appearances.push_back({path,true,"fixture",origin,"person-"+std::to_string(i),shared.model.path});
 }
 shared.command={"career","CE-001",5,7,3,true};update(0,0,0,nullptr);
 std::set<std::string> ids;for(unsigned i=0;i<3;++i)ids.insert(activeModels[i].id);assert(ids.size()==3&&shared.rendered==7&&shared.status=="confirmed");
 const auto count=created;const auto loads=loadPaths.size();update(0,0,0,nullptr);shared.command.revision++;update(0,0,0,nullptr);assert(created==count&&loadPaths.size()==loads);
 // Only one failed variant falls back; the other appearances remain distinct.
 const auto failedPath=activeModels[0].path;clearObjects();failPaths={failedPath,shared.model.path};update(0,0,0,nullptr);
 assert(!activeModels[0].aircraftNative&&activeModels[1].aircraftNative&&activeModels[2].aircraftNative&&shared.rendered==7);
 const auto failedLoads=loadPaths.size();update(0,0,0,nullptr);assert(loadPaths.size()==failedLoads);failPaths.clear();
 // Loading replies from an earlier assignment must not populate the new seats.
 clearObjects();deferLoads=true;update(0,0,0,nullptr);assert(pending.size()==3&&shared.status=="loading"&&shared.rendered==0);
 auto previous=pending;pending.clear();const auto oldFirst=appearanceForSeat(shared.appearances,"career",shared.command.mission,0).id;
 for(int n=0;appearanceForSeat(shared.appearances,"career",shared.command.mission,0).id==oldFirst;++n)shared.command.mission="NEXT-"+std::to_string(n);
 update(0,0,0,nullptr);assert(pending.size()==3);
 const int rejected=unloaded;for(const auto& p:previous)p.callback(makeObject(p.path),p.ref);
 assert(unloaded==rejected+3);for(auto object:objects)assert(!object);
 auto current=pending;pending.clear();for(const auto& p:current)p.callback(makeObject(p.path),p.ref);
 update(0,0,0,nullptr);assert(shared.status=="confirmed"&&shared.rendered==7);deferLoads=false;
 // Aircraft switch invalidates all three pending callbacks.
 clearObjects();deferLoads=true;update(0,0,0,nullptr);previous=pending;pending.clear();clearObjects();
 for(const auto& p:previous){p.callback(makeObject(p.path),p.ref);}
 for(auto object:objects){assert(!object);}
 // Bonanza profiles use five seats, their own CG and aft-facing middle row.
 clearObjects();deferLoads=false;shared.appearances.clear();shared.model=bundledPassenger(pluginRoot,"fixture");
 for(const auto& aircraftProfile:visualProfiles){
  if(aircraftProfile.seatCount!=5)continue;
  shared.relativePath=aircraftProfile.path;shared.checkedHash=aircraftProfile.hash;
  shared.fullPath="/tmp/bonanza.acf";shared.checkedPath=shared.fullPath;shared.planeEpoch=shared.hashEpoch=20;
  shared.hasCommand=true;shared.command={"career","BONANZA",30,31,5,true,aircraftProfile.id};
  const auto start=positions.size();update(0,0,0,nullptr);
  assert(shared.status=="confirmed"&&shared.rendered==31&&positions.size()==start+5);
  for(unsigned i=0;i<5;++i){const auto& position=positions[start+i];const auto& seat=aircraftProfile.positions[i];
   assert(close(position.x,seat.x)&&close(position.y,seat.y-aircraftProfile.cgY)&&close(position.z,seat.z-aircraftProfile.cgZ));
   assert(close(position.heading,(i==1||i==2)?180.f:0.f));
  }
  const auto beforeRepeat=created;update(0,0,0,nullptr);assert(created==beforeRepeat);
  shared.command.limit=3;shared.command.revision++;update(0,0,0,nullptr);assert(shared.rendered==7);
  shared.command.limit=5;shared.command.revision++;update(0,0,0,nullptr);assert(shared.rendered==31);
  ground=false;shared.command.mask=0;shared.command.mission="";shared.command.revision++;
  update(0,0,0,nullptr);assert(shared.status=="removal_deferred"&&shared.rendered==31);
  ground=true;update(0,0,0,nullptr);assert(shared.rendered==0);
  shared.command={"career","WRONG",40,7,3,true,profile};update(0,0,0,nullptr);assert(shared.status=="incompatible"&&shared.rendered==0);
  shared.command={"career","BONANZA",41,31,5,true,aircraftProfile.id};
  shared.checkedHash="wrong-hash";update(0,0,0,nullptr);assert(shared.status=="incompatible"&&shared.rendered==0);
  shared.checkedHash=aircraftProfile.hash;clearObjects();deferLoads=true;update(0,0,0,nullptr);
  assert(pending.size()==5);auto old=pending;pending.clear();const auto beforeSwitch=unloaded;planeChanged();
  for(const auto& request:old)request.callback(makeObject(request.path),request.ref);
  assert(unloaded==beforeSwitch+5&&!shared.hasCommand);for(auto object:objects)assert(!object);
  deferLoads=false;
 }
 enabled=false;clearObjects();
 std::cout<<"SDK MOCKS ONLY: C172 and both five-seat Bonanzas, CG, reversed middle seats, profile isolation, startup, three stable appearances, per-model origins, visibility, per-seat fallback and stale callbacks passed\n";
}
