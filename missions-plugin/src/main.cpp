#include "XPLMPlugin.h"
#include "XPLMUtilities.h"
#include "XPLMDisplay.h"
#include "XPLMMenus.h"
#include "XPLMProcessing.h"
#include "config.hpp"
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>

namespace {
using namespace bmair::missions;
XPLMWindowID window=nullptr;
XPLMMenuID menu=nullptr;
int menuItem=-1,backendPort=3000;
bool enabled=false,showOffline=false,retryPending=false;
std::string offlineURL;
decltype(&XPLMWindowSetURL) setURL=nullptr;
decltype(&XPLMWindowAddBrowserFunction) addBrowserFunction=nullptr;
decltype(&XPLMReturnString) returnString=nullptr;
std::array<XPLMCommandRef,3> commands{};
constexpr std::array<const char*,3> commandNames={"bm_air/missions/toggle","bm_air/missions/reload","bm_air/missions/full"};
constexpr std::array<const char*,3> commandDescriptions={"BM Air: abrir/fechar central de missoes","BM Air: recarregar painel de missoes","BM Air: abrir interface completa no jogo"};
void log(const std::string& text) { XPLMDebugString(("[BM Air Missions] "+text+"\n").c_str()); }
void releaseFocus() { if(window && XPLMHasKeyboardFocus(window)) XPLMTakeKeyboardFocus(nullptr); }
void load(bool full=false) {
    if(!window) return;
    showOffline=false;
    setURL(window,backendURL(backendPort,full).c_str());
}
const char* retry(XPLMWindowID,const char*,void*) {
    // Only navigation to our fixed loopback URL is exposed to the page.
    // No shell commands, filesystem access or simulator writes.
    retryPending=true;
    return returnString("null");
}
void loaded(XPLMWindowID,const char* url,void*) { log("pagina carregada: "+std::string(url ? url : "(sem URL)")); }
void failed(XPLMWindowID,const char* url,const char* error,void*) {
    log("falha de navegacao: "+std::string(error ? error : "sem detalhes"));
    // Defer URL changes until the flight loop, outside the browser callback.
    if(!url || std::string(url)!=offlineURL) showOffline=true;
}
bool createWindow() {
    if(window) return true;
    int left=0,top=0,right=0,bottom=0;
    XPLMGetScreenBoundsGlobal(&left,&top,&right,&bottom);
    const int width=std::clamp(right-left-80,600,960), height=std::clamp(top-bottom-100,480,780);
    XPLMCreateWindow_t params{};
    params.structSize=sizeof(params); params.left=left+40; params.top=top-50;
    params.right=params.left+width; params.bottom=params.top-height; params.visible=1;
    params.decorateAsFloatingWindow=xplm_WindowDecorationRoundRectangle;
    params.layer=xplm_WindowLayerFloatingWindows;
    params.contentType=xplm_WindowContentTypeBrowser;
    params.browserLoadFinishedFunc=loaded; params.browserLoadErrorFunc=failed;
    // Browser windows draw themselves and receive native browser mouse/key input.
    window=XPLMCreateWindowEx(&params);
    if(!window) { log("ERRO: o runtime nao criou a janela de navegador integrado"); return false; }
    XPLMSetWindowTitle(window,"BM Air - Central de missoes");
    XPLMSetWindowResizingLimits(window,600,480,1600,1200);
    addBrowserFunction(window,"bmAirRetry",retry,nullptr);
    load();
    return true;
}
void open(bool full=false) {
    if(!enabled || !createWindow()) return;
    XPLMSetWindowIsVisible(window,1);
    XPLMBringWindowToFront(window);
    XPLMTakeKeyboardFocus(window);
    if(full) load(true);
}
void toggle() {
    if(window && XPLMGetWindowIsVisible(window)) { releaseFocus(); XPLMSetWindowIsVisible(window,0); }
    else open();
}
int command(XPLMCommandRef ref,XPLMCommandPhase phase,void*) {
    if(!enabled) return 1;
    if(phase==xplm_CommandBegin) {
        if(ref==commands[0]) toggle();
        else if(ref==commands[1]) { open(); load(); }
        else if(ref==commands[2]) open(true);
    }
    return 0;
}
void menuHandler(void*,void* ref) {
    const auto item=reinterpret_cast<intptr_t>(ref);
    if(item==1) open();
    else if(item==2) { open(); load(); }
    else if(item==3) open(true);
}
float update(float,float,int,void*) {
    if(!window) return 0.25f;
    if(!XPLMGetWindowIsVisible(window)) releaseFocus();
    if(retryPending) { retryPending=false; load(); }
    else if(showOffline) { showOffline=false; setURL(window,offlineURL.c_str()); }
    return 0.25f;
}
}
PLUGIN_API int XPluginStart(char* name,char* signature,char* description) {
    std::strcpy(name,"BM Air Missions"); std::strcpy(signature,"local.bmair.missions.v1");
    std::strcpy(description,"BM Air: central de missoes compacta e interface completa dentro do X-Plane.");
    int xp=0,sdk=0,host=0; XPLMGetVersions(&xp,&sdk,&host);
    setURL=reinterpret_cast<decltype(setURL)>(XPLMFindSymbol("XPLMWindowSetURL"));
    addBrowserFunction=reinterpret_cast<decltype(addBrowserFunction)>(XPLMFindSymbol("XPLMWindowAddBrowserFunction"));
    returnString=reinterpret_cast<decltype(returnString)>(XPLMFindSymbol("XPLMReturnString"));
    if(xp<12440 || sdk<440 || !setURL || !addBrowserFunction || !returnString) {
        log("ERRO: requer X-Plane 12.4.4+, SDK runtime 4.4 e navegador integrado"); return 0;
    }
    XPLMEnableFeature("XPLM_USE_NATIVE_PATHS",1);
    char binary[2048]{},root[2048]{};
    XPLMGetPluginInfo(XPLMGetMyID(),nullptr,binary,nullptr,nullptr); XPLMGetSystemPath(root);
    auto path=std::filesystem::path(binary);
    if(path.is_relative()) path=std::filesystem::path(root)/path;
    const auto folder=path.parent_path().parent_path();
    std::error_code fileError;
    if(!std::filesystem::is_regular_file(folder/"ui/offline.html",fileError)) { log("ERRO: falta ui/offline.html; instale o pacote completo"); return 0; }
    offlineURL=fileURL((folder/"ui/offline.html").string());
    std::ifstream config(folder/"backend-port.txt");
    if(config) {
        std::string value((std::istreambuf_iterator<char>(config)),{});
        try { backendPort=parsePort(value); } catch(const std::exception& e) { log(e.what()); return 0; }
    }
    for(size_t i=0;i<commands.size();i++) {
        commands[i]=XPLMCreateCommand(commandNames[i],commandDescriptions[i]);
        XPLMRegisterCommandHandler(commands[i],command,1,nullptr);
    }
    log("v0.1.0 carregado; backend "+backendURL(backendPort));
    return 1;
}
PLUGIN_API int XPluginEnable() {
    if(enabled) return 1;
    enabled=true;
    menuItem=XPLMAppendMenuItem(XPLMFindPluginsMenu(),"BM Air - Missoes",nullptr,0);
    if(menuItem>=0) menu=XPLMCreateMenu("BM Air - Missoes",XPLMFindPluginsMenu(),menuItem,menuHandler,nullptr);
    if(menu) {
        XPLMAppendMenuItem(menu,"Abrir central de missoes",reinterpret_cast<void*>(intptr_t(1)),0);
        XPLMAppendMenuItem(menu,"Recarregar painel / reconectar",reinterpret_cast<void*>(intptr_t(2)),0);
        XPLMAppendMenuItem(menu,"Abrir interface completa",reinterpret_cast<void*>(intptr_t(3)),0);
    }
    XPLMRegisterFlightLoopCallback(update,0.25f,nullptr);
    return 1;
}
PLUGIN_API void XPluginDisable() {
    if(!enabled) return;
    enabled=false; releaseFocus();
    if(window) XPLMDestroyWindow(window);
    window=nullptr; showOffline=false; retryPending=false;
    XPLMUnregisterFlightLoopCallback(update,nullptr);
    if(menu) XPLMDestroyMenu(menu);
    menu=nullptr;
    if(menuItem>=0) XPLMRemoveMenuItem(XPLMFindPluginsMenu(),menuItem);
    menuItem=-1;
}
PLUGIN_API void XPluginStop() {
    XPluginDisable();
    for(auto& ref:commands) if(ref) { XPLMUnregisterCommandHandler(ref,command,1,nullptr); ref=nullptr; }
}
PLUGIN_API void XPluginReceiveMessage(XPLMPluginID,int,void*) {}
