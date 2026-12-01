#include "XPLMPlugin.h"
#include "XPLMUtilities.h"
#include "XPLMDataAccess.h"
#include "XPLMProcessing.h"
#include "XPLMCamera.h"
#include "XPLMDisplay.h"
#include "XPLMMenus.h"
#include "XPLMScenery.h"
#include "XPLMGraphics.h"
#include "walker.hpp"
#include <array>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <string>

namespace {
using namespace bmair::walk;
bool enabled=false, active=false, ownsCamera=false, keyRegistered=false;
Position position;
Input keyboard, commands;
MouseLook mouseLook;
bool mouseLookEnabled=true;
double groundY=0, anchorX=0, anchorY=0, anchorZ=0;
std::chrono::steady_clock::time_point lastFrame;
XPLMDataRef localX=nullptr, localY=nullptr, localZ=nullptr, heading=nullptr;
XPLMDataRef onGround=nullptr, speed=nullptr, paused=nullptr, replay=nullptr;
XPLMDataRef activeRef=nullptr;
XPLMProbeRef probe=nullptr;
XPLMCommandRef outsideView=nullptr, cockpitView=nullptr;
XPLMMenuID menu=nullptr;
int parentItem=-1;

void log(const char* message) {
    const auto line=std::string("[BM Air Walkaround] ")+message+"\n";
    XPLMDebugString(line.c_str());
}
void tell(const char* message) { log(message); XPLMSpeakString(message); }
bool allowed() {
    return canWalk(XPLMGetDatai(onGround)==1,XPLMGetDataf(speed),XPLMGetDatai(replay)!=0);
}
void clearInput() { keyboard={}; commands={}; mouseLook.reset(); }
void toggleMouseLook() {
    mouseLookEnabled=!mouseLookEnabled;
    mouseLook.reset();
    tell(mouseLookEnabled ? "BM Air: mouse para olhar, sensibilidade 150 por cento." :
        "BM Air: mouse livre. Pressione M para voltar a olhar.");
}
void updateMouseLook() {
    int x=0,y=0,left=0,top=0,right=0,bottom=0;
    XPLMGetMouseLocationGlobal(&x,&y);
    XPLMGetScreenBoundsGlobal(&left,&top,&right,&bottom);
    // Suspend when outside the sim desktop or over the menu bar. Re-prime
    // on return, rather than applying mouse movement made in another window.
    const bool inside=x>=left && x<right && y>=bottom && y<top-32;
    position=mouseLook.sample(position,x,y,mouseLookEnabled && inside);
}
void leave(bool cockpit) {
    const bool wasActive=active;
    active=false;
    clearInput();
    // Never release a different plugin's camera after ours has been taken away.
    if(ownsCamera) { ownsCamera=false; XPLMDontControlCamera(); }
    if(wasActive && cockpit && cockpitView) XPLMCommandOnce(cockpitView);
    if(wasActive) log("modo a pe encerrado");
}
bool groundAt(Position& target, bool entering) {
    XPLMProbeInfo_t info{}; info.structSize=sizeof(info);
    const auto result=XPLMProbeTerrainXYZ(probe,float(target.x),float(target.y+5),float(target.z),&info);
    if(!usableGround(result==xplm_ProbeHitTerrain,info.is_wet!=0,info.locationY,info.normalY,groundY,entering)) return false;
    groundY=info.locationY;
    return true;
}
int camera(XPLMCameraPosition_t* out, int losing, void*) {
    if(losing) {
        ownsCamera=false; active=false; clearInput();
        log("camera liberada para outra vista ou plugin");
        return 0;
    }
    if(!active || !out) return 0;
    out->x=float(position.x); out->y=float(position.y); out->z=float(position.z);
    out->heading=position.heading; out->pitch=position.pitch; out->roll=0; out->zoom=1;
    return 1;
}
void enter() {
    if(!enabled || active) return;
    if(!allowed() || XPLMGetDatai(paused)!=0) {
        tell("BM Air: pare a aeronave no solo, fora de pausa e replay, para sair."); return;
    }
    if(XPLMIsCameraBeingControlled(nullptr)) {
        tell("BM Air: libere a camera de outro plugin antes de caminhar."); return;
    }
    position={XPLMGetDatad(localX),XPLMGetDatad(localY),XPLMGetDatad(localZ),XPLMGetDataf(heading),0};
    if(!std::isfinite(position.x) || !std::isfinite(position.y) || !std::isfinite(position.z) || !std::isfinite(position.heading)) {
        tell("BM Air: posicao da aeronave indisponivel."); return;
    }
    anchorX=position.x; anchorY=position.y; anchorZ=position.z;
    const double radians=position.heading*pi/180;
    // Start four metres to the left. This generic offset can intersect a large
    // aircraft; individual door/cabin profiles are outside this first version.
    position.x-=4*std::cos(radians); position.z-=4*std::sin(radians);
    if(!groundAt(position,true)) {
        tell("BM Air: nao foi encontrado solo seco e caminhavel ao lado da aeronave."); return;
    }
    clearInput(); mouseLookEnabled=true; position.y=groundY+eyeHeight(keyboard);
    XPLMCommandOnce(outsideView);
    active=true; ownsCamera=true; lastFrame=std::chrono::steady_clock::now();
    XPLMControlCamera(xplm_ControlCameraUntilViewChanges,camera,nullptr);
    tell("BM Air: modo a pe. W A S D para andar, mouse para olhar a 150 por cento, M para liberar o mouse, Escape para voltar.");
}
Input combinedInput() {
    Input result;
    const std::array<bool Input::*,10> fields={&Input::forward,&Input::back,&Input::left,&Input::right,
        &Input::lookLeft,&Input::lookRight,&Input::lookUp,&Input::lookDown,&Input::fast,&Input::crouch};
    for(auto field:fields) result.*field=keyboard.*field || commands.*field;
    return result;
}
float update(float,float,int,void*) {
    const auto now=std::chrono::steady_clock::now();
    const double dt=std::chrono::duration<double>(now-lastFrame).count(); lastFrame=now;
    if(!active) return -1;
    const double x=XPLMGetDatad(localX), y=XPLMGetDatad(localY), z=XPLMGetDatad(localZ);
    // End rather than using stale local coordinates after a relocation/rebase.
    if(!allowed() || !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z) ||
       std::hypot(x-anchorX,z-anchorZ)>2 || std::abs(y-anchorY)>2) { leave(true); return -1; }
    if(XPLMGetDatai(paused)!=0 || !XPLMHasKeyboardFocus(nullptr) || dt>0.5) {
        clearInput(); return -1;
    }
    updateMouseLook();
    const Input input=combinedInput();
    Position next=advance(position,input,dt);
    if(groundAt(next,false)) { position.x=next.x; position.z=next.z; }
    position.heading=next.heading; position.pitch=next.pitch;
    position.y=groundY+eyeHeight(input);
    return -1;
}
bool* keyField(unsigned char key) {
    switch(key) {
        case XPLM_VK_W: return &keyboard.forward;
        case XPLM_VK_S: return &keyboard.back;
        case XPLM_VK_A: return &keyboard.left;
        case XPLM_VK_D: return &keyboard.right;
        case XPLM_VK_LEFT: return &keyboard.lookLeft;
        case XPLM_VK_RIGHT: return &keyboard.lookRight;
        case XPLM_VK_UP: return &keyboard.lookUp;
        case XPLM_VK_DOWN: return &keyboard.lookDown;
        case XPLM_VK_C: return &keyboard.fast;
        case XPLM_VK_X: return &keyboard.crouch;
        default: return nullptr;
    }
}
int key(char, XPLMKeyFlags flags, char virtualKey, void*) {
    if(!active) return 1;
    const auto code=static_cast<unsigned char>(virtualKey);
    if(code==XPLM_VK_ESCAPE) {
        if(flags & xplm_DownFlag) leave(true);
        return 0;
    }
    if(code==XPLM_VK_M) {
        if((flags & (xplm_ControlFlag|xplm_OptionAltFlag)) || XPLMGetDatai(paused)!=0) return 1;
        if(flags & xplm_DownFlag) toggleMouseLook();
        return 0;
    }
    bool* field=keyField(code);
    if(!field) return 1;
    if(flags & xplm_UpFlag) { *field=false; return 0; }
    if((flags & (xplm_ControlFlag|xplm_OptionAltFlag)) || XPLMGetDatai(paused)!=0) {
        clearInput(); return 1;
    }
    *field=true;
    return 0;
}
enum Action { Toggle, Return, Forward, Back, Left, Right, LookLeft, LookRight, LookUp, LookDown, Fast, Crouch, ToggleMouse };
struct Binding { const char* name; const char* description; Action action; XPLMCommandRef ref=nullptr; };
std::array<Binding,13> bindings={{
    {"bm_air/walkaround/toggle","BM Air: sair da aeronave / voltar ao cockpit",Toggle},
    {"bm_air/walkaround/return","BM Air: voltar ao cockpit",Return},
    {"bm_air/walkaround/forward","BM Air a pe: andar para frente",Forward},
    {"bm_air/walkaround/back","BM Air a pe: andar para tras",Back},
    {"bm_air/walkaround/left","BM Air a pe: andar para esquerda",Left},
    {"bm_air/walkaround/right","BM Air a pe: andar para direita",Right},
    {"bm_air/walkaround/look_left","BM Air a pe: olhar para esquerda",LookLeft},
    {"bm_air/walkaround/look_right","BM Air a pe: olhar para direita",LookRight},
    {"bm_air/walkaround/look_up","BM Air a pe: olhar para cima",LookUp},
    {"bm_air/walkaround/look_down","BM Air a pe: olhar para baixo",LookDown},
    {"bm_air/walkaround/fast","BM Air a pe: correr",Fast},
    {"bm_air/walkaround/crouch","BM Air a pe: agachar",Crouch},
    {"bm_air/walkaround/toggle_mouse","BM Air a pe: ativar/desativar olhar com mouse (150%)",ToggleMouse}
}};
int command(XPLMCommandRef, XPLMCommandPhase phase, void* ref) {
    const auto action=static_cast<Binding*>(ref)->action;
    if(!enabled) return 1;
    if(action==Toggle || action==Return) {
        if(phase==xplm_CommandBegin) {
            if(action==Return || active) leave(true); else enter();
        }
        return 0;
    }
    if(!active) return 1;
    if(action==ToggleMouse) {
        if(phase==xplm_CommandBegin) toggleMouseLook();
        return 0;
    }
    const std::array<bool Input::*,10> fields={&Input::forward,&Input::back,&Input::left,&Input::right,
        &Input::lookLeft,&Input::lookRight,&Input::lookUp,&Input::lookDown,&Input::fast,&Input::crouch};
    commands.*fields[static_cast<size_t>(action-Forward)]=phase!=xplm_CommandEnd;
    return 0;
}
void menuHandler(void*,void* item) {
    const auto action=reinterpret_cast<intptr_t>(item);
    if(action==1) { if(active) leave(true); else enter(); }
    else if(action==2) leave(true);
    else tell("BM Air a pe: W A S D andar; mouse olhar a 150 por cento; M libera o mouse; setas tambem olham; C correr; X agachar; Escape cockpit.");
}
int readActive(void*) { return active ? 1 : 0; }
}

PLUGIN_API int XPluginStart(char* name,char* signature,char* description) {
    std::strcpy(name,"BM Air Walkaround");
    std::strcpy(signature,"local.bmair.walkaround.v1");
    std::strcpy(description,"BM Air: caminhada em primeira pessoa no X-Plane 12 (experimental).");
    int xp=0,sdk=0,host=0; XPLMGetVersions(&xp,&sdk,&host);
    if(xp<12000) { log("requer X-Plane 12"); return 0; }
    localX=XPLMFindDataRef("sim/flightmodel/position/local_x");
    localY=XPLMFindDataRef("sim/flightmodel/position/local_y");
    localZ=XPLMFindDataRef("sim/flightmodel/position/local_z");
    heading=XPLMFindDataRef("sim/flightmodel/position/psi");
    onGround=XPLMFindDataRef("sim/flightmodel/failures/onground_any");
    speed=XPLMFindDataRef("sim/flightmodel/position/groundspeed");
    paused=XPLMFindDataRef("sim/time/paused");
    replay=XPLMFindDataRef("sim/time/is_in_replay");
    outsideView=XPLMFindCommand("sim/view/free_camera");
    cockpitView=XPLMFindCommand("sim/view/3d_cockpit_cmnd_look");
    if(!localX || !localY || !localZ || !heading || !onGround || !speed || !paused || !replay || !outsideView || !cockpitView) {
        log("dataref ou comando obrigatorio indisponivel"); return 0;
    }
    activeRef=XPLMRegisterDataAccessor("bm_air/walkaround/active",xplmType_Int,0,
        readActive,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr,nullptr);
    if(!activeRef) return 0;
    for(auto& binding:bindings) {
        binding.ref=XPLMCreateCommand(binding.name,binding.description);
        XPLMRegisterCommandHandler(binding.ref,command,1,&binding);
    }
    log("v0.1.1 carregado; mouse look 150%; ative no menu Plugins > BM Air - Caminhada");
    return 1;
}
PLUGIN_API int XPluginEnable() {
    if(enabled) return 1;
    probe=XPLMCreateProbe(xplm_ProbeY);
    if(!probe) return 0;
    keyRegistered=XPLMRegisterKeySniffer(key,0,nullptr)!=0;
    if(!keyRegistered) { XPLMDestroyProbe(probe); probe=nullptr; return 0; }
    enabled=true;
    parentItem=XPLMAppendMenuItem(XPLMFindPluginsMenu(),"BM Air - Caminhada",nullptr,0);
    if(parentItem>=0) menu=XPLMCreateMenu("BM Air - Caminhada",XPLMFindPluginsMenu(),parentItem,menuHandler,nullptr);
    if(menu) {
        XPLMAppendMenuItem(menu,"Sair da aeronave / voltar",reinterpret_cast<void*>(intptr_t(1)),0);
        XPLMAppendMenuItem(menu,"Voltar ao cockpit",reinterpret_cast<void*>(intptr_t(2)),0);
        XPLMAppendMenuItem(menu,"Controles e ajuda",reinterpret_cast<void*>(intptr_t(3)),0);
    }
    lastFrame=std::chrono::steady_clock::now();
    XPLMRegisterFlightLoopCallback(update,-1,nullptr);
    return 1;
}
PLUGIN_API void XPluginDisable() {
    if(!enabled) return;
    leave(true); enabled=false;
    XPLMUnregisterFlightLoopCallback(update,nullptr);
    if(keyRegistered) XPLMUnregisterKeySniffer(key,0,nullptr);
    keyRegistered=false;
    if(probe) XPLMDestroyProbe(probe);
    probe=nullptr;
    if(menu) XPLMDestroyMenu(menu);
    menu=nullptr;
    if(parentItem>=0) XPLMRemoveMenuItem(XPLMFindPluginsMenu(),parentItem);
    parentItem=-1;
}
PLUGIN_API void XPluginStop() {
    XPluginDisable();
    for(auto& binding:bindings) if(binding.ref) XPLMUnregisterCommandHandler(binding.ref,command,1,&binding);
    if(activeRef) XPLMUnregisterDataAccessor(activeRef);
    activeRef=nullptr;
}
PLUGIN_API void XPluginReceiveMessage(XPLMPluginID,int message,void* param) {
    if(message==XPLM_MSG_SCENERY_LOADED || (message==XPLM_MSG_PLANE_LOADED && reinterpret_cast<intptr_t>(param)==0)) leave(true);
}
