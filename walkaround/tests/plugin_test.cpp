// Runtime doubles against official SDK headers. These exercise callbacks and
// lifecycle; they do not prove the visual result in X-Plane.
#include "../src/main.cpp"
#include <cassert>
#include <iostream>
#include <map>

namespace mock {
std::map<std::string,double> data;
std::map<std::string,int> commandIds;
XPLMCameraControl_f camera=nullptr;
bool cameraControlled=false, hit=true, wet=false, focus=true, failProbe=false, failKeys=false;
float terrain=100, normal=1;
int relinquished=0, cockpits=0, probes=0, loops=0, keys=0, handlers=0, menus=0, accessors=0;
int mouseX=500, mouseY=500;
}
extern "C" {
void XPLMDebugString(const char*) {}
void XPLMSpeakString(const char*) {}
void XPLMGetVersions(int* xp,int* sdk,int* host) { *xp=12440; *sdk=440; *host=1; }
XPLMDataRef XPLMFindDataRef(const char* name) { return &mock::data[name]; }
int XPLMGetDatai(XPLMDataRef ref) { return int(*static_cast<double*>(ref)); }
float XPLMGetDataf(XPLMDataRef ref) { return float(*static_cast<double*>(ref)); }
double XPLMGetDatad(XPLMDataRef ref) { return *static_cast<double*>(ref); }
XPLMDataRef XPLMRegisterDataAccessor(const char*,XPLMDataTypeID,int,XPLMGetDatai_f,XPLMSetDatai_f,
    XPLMGetDataf_f,XPLMSetDataf_f,XPLMGetDatad_f,XPLMSetDatad_f,XPLMGetDatavi_f,XPLMSetDatavi_f,
    XPLMGetDatavf_f,XPLMSetDatavf_f,XPLMGetDatab_f,XPLMSetDatab_f,void*,void*) { mock::accessors++; return &mock::accessors; }
void XPLMUnregisterDataAccessor(XPLMDataRef) { mock::accessors--; }
XPLMCommandRef XPLMFindCommand(const char* name) { return &mock::commandIds[name]; }
XPLMCommandRef XPLMCreateCommand(const char* name,const char*) { return XPLMFindCommand(name); }
void XPLMRegisterCommandHandler(XPLMCommandRef,XPLMCommandCallback_f,int,void*) { mock::handlers++; }
void XPLMUnregisterCommandHandler(XPLMCommandRef,XPLMCommandCallback_f,int,void*) { mock::handlers--; }
void XPLMCommandOnce(XPLMCommandRef ref) { if(ref==cockpitView) mock::cockpits++; }
int XPLMIsCameraBeingControlled(XPLMCameraControlDuration*) { return mock::cameraControlled; }
void XPLMControlCamera(XPLMCameraControlDuration,XPLMCameraControl_f cb,void*) { mock::cameraControlled=true; mock::camera=cb; }
void XPLMDontControlCamera() { mock::relinquished++; mock::cameraControlled=false; mock::camera=nullptr; }
XPLMProbeRef XPLMCreateProbe(XPLMProbeType) { if(mock::failProbe) return nullptr; mock::probes++; return &mock::probes; }
void XPLMDestroyProbe(XPLMProbeRef) { mock::probes--; }
XPLMProbeResult XPLMProbeTerrainXYZ(XPLMProbeRef,float x,float,float z,XPLMProbeInfo_t* info) {
    info->locationX=x; info->locationZ=z; info->locationY=mock::terrain;
    info->normalY=mock::normal; info->is_wet=mock::wet;
    return mock::hit ? xplm_ProbeHitTerrain : xplm_ProbeMissed;
}
int XPLMRegisterKeySniffer(XPLMKeySniffer_f,int,void*) { if(mock::failKeys) return 0; mock::keys++; return 1; }
int XPLMUnregisterKeySniffer(XPLMKeySniffer_f,int,void*) { mock::keys--; return 1; }
int XPLMHasKeyboardFocus(XPLMWindowID) { return mock::focus; }
void XPLMGetMouseLocationGlobal(int* x,int* y) { *x=mock::mouseX; *y=mock::mouseY; }
void XPLMGetScreenBoundsGlobal(int* left,int* top,int* right,int* bottom) { *left=0; *top=1080; *right=1920; *bottom=0; }
void XPLMRegisterFlightLoopCallback(XPLMFlightLoop_f,float,void*) { mock::loops++; }
void XPLMUnregisterFlightLoopCallback(XPLMFlightLoop_f,void*) { mock::loops--; }
XPLMMenuID XPLMFindPluginsMenu() { return &mock::menus; }
int XPLMAppendMenuItem(XPLMMenuID,const char*,void*,int) { return 0; }
XPLMMenuID XPLMCreateMenu(const char*,XPLMMenuID,int,XPLMMenuHandler_f,void*) { mock::menus++; return &mock::menus; }
void XPLMDestroyMenu(XPLMMenuID) { mock::menus--; }
void XPLMRemoveMenuItem(XPLMMenuID,int) {}
}
void frame() {
    lastFrame=std::chrono::steady_clock::now()-std::chrono::milliseconds(100);
    update(0,0,0,nullptr);
}
int main() {
    char name[256]{},sig[256]{},desc[256]{};
    assert(XPluginStart(name,sig,desc));
    assert(mock::handlers==13 && mock::accessors==1);
    mock::failProbe=true; assert(!XPluginEnable()); assert(mock::probes==0);
    mock::failProbe=false; mock::failKeys=true;
    assert(!XPluginEnable()); assert(mock::probes==0 && mock::loops==0);
    mock::failKeys=false;
    assert(XPluginEnable()); assert(XPluginEnable());
    assert(mock::keys==1 && mock::loops==1 && mock::probes==1);
    mock::data["sim/flightmodel/position/local_y"]=101;
    enter(); assert(!active); // Airborne.
    mock::data["sim/flightmodel/failures/onground_any"]=1;
    mock::data["sim/time/is_in_replay"]=1; enter(); assert(!active);
    mock::data["sim/time/is_in_replay"]=0;
    mock::wet=true; enter(); assert(!active); mock::wet=false;
    mock::hit=false; enter(); assert(!active); mock::hit=true;
    mock::cameraControlled=true; enter(); assert(!active); mock::cameraControlled=false;
    enter(); assert(active && ownsCamera && readActive(nullptr)==1);
    XPLMCameraPosition_t view{};
    assert(mock::camera(&view,0,nullptr)==1);
    assert(std::abs(view.y-101.7f)<1e-4);
    // At 150%, 100 boxels turn the view 22.5 degrees, independent of dt.
    frame(); assert(position.heading==0);
    mock::mouseX+=100; mock::mouseY+=100;
    frame(); assert(std::abs(position.heading-22.5f)<1e-4 && std::abs(position.pitch-22.5f)<1e-4);
    key(0,xplm_DownFlag,XPLM_VK_M,nullptr);
    mock::mouseX+=200; frame(); assert(std::abs(position.heading-22.5f)<1e-4);
    // Holding M must not toggle repeatedly; only the down edge toggles.
    key(0,0,XPLM_VK_M,nullptr); assert(!mouseLookEnabled);
    command(nullptr,xplm_CommandBegin,&bindings[12]);
    frame(); assert(std::abs(position.heading-22.5f)<1e-4);
    mock::mouseX+=100; frame(); assert(std::abs(position.heading-45.f)<1e-4);
    mock::data["sim/time/paused"]=1;
    mock::mouseX+=100; frame(); mock::data["sim/time/paused"]=0;
    frame(); assert(std::abs(position.heading-45.f)<1e-4); // No jump on unpause.
    mock::mouseX=-100; frame();
    mock::mouseX=500; frame(); assert(std::abs(position.heading-45.f)<1e-4); // Re-entry primes.
    mock::focus=false; mock::mouseX+=100; frame(); mock::focus=true;
    frame(); assert(std::abs(position.heading-45.f)<1e-4);
    // Reset heading for the movement checks below.
    position.heading=0;
    assert(key(0,xplm_DownFlag,XPLM_VK_W,nullptr)==0);
    const double before=position.z; frame(); assert(position.z<before);
    // A ledge or missing terrain blocks horizontal movement.
    mock::terrain=110;
    const double ledge=position.z; frame(); assert(position.z==ledge);
    mock::terrain=100;
    mock::data["sim/time/paused"]=1;
    frame(); assert(position.z==ledge && !keyboard.forward);
    mock::data["sim/time/paused"]=0;
    command(nullptr,xplm_CommandBegin,&bindings[2]); frame(); assert(position.z<ledge);
    command(nullptr,xplm_CommandEnd,&bindings[2]); assert(!commands.forward);
    key(0,xplm_DownFlag,XPLM_VK_W,nullptr); mock::focus=false;
    frame(); assert(!keyboard.forward); mock::focus=true;
    // Camera takeover must not release the new owner's camera or force cockpit.
    const int releases=mock::relinquished, cockpits=mock::cockpits;
    mock::camera(nullptr,1,nullptr); assert(!active && !ownsCamera);
    leave(true); assert(mock::relinquished==releases && mock::cockpits==cockpits);
    assert(key(0,xplm_DownFlag,XPLM_VK_W,nullptr)==1);
    mock::cameraControlled=false; enter();
    key(0,xplm_DownFlag,XPLM_VK_ESCAPE,nullptr);
    assert(!active && mock::cockpits==cockpits+1);
    enter(); mock::data["sim/flightmodel/position/groundspeed"]=1;
    frame(); assert(!active); mock::data["sim/flightmodel/position/groundspeed"]=0;
    enter(); mock::data["sim/flightmodel/position/local_x"]=500;
    frame(); assert(!active); // Reposition/local origin change.
    enter(); XPluginReceiveMessage(0,XPLM_MSG_PLANE_LOADED,nullptr); assert(!active);
    enter(); XPluginDisable(); XPluginDisable();
    assert(!active && mock::probes==0 && mock::keys==0 && mock::loops==0 && mock::menus==0);
    assert(XPluginEnable()); XPluginStop();
    assert(mock::handlers==0 && mock::accessors==0 && mock::probes==0 && mock::keys==0);
    std::cout<<"Walkaround: callbacks, controle de camera, entrada/saida e limpeza OK (doubles)\n";
}
