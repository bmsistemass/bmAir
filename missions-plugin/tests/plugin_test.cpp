// Explicit SDK runtime doubles; this does not render a browser in X-Plane.
#include "../src/main.cpp"
#include <cassert>
#include <iostream>
#include <map>
#include <vector>
namespace mock {
int xp=12441,sdk=440,handlers=0,loops=0,menus=0,windows=0;
bool browser=true,visible=false,failWindow=false;
XPLMWindowID focused=nullptr;
std::string binary,lastURL;
XPLMCreateWindow_t params{};
XPLMBrowserCallback_f retry=nullptr;
std::map<std::string,int> refs;
}
extern "C" {
void XPLMDebugString(const char*) {}
void XPLMGetVersions(int* xp,int* sdk,int* host) { *xp=mock::xp; *sdk=mock::sdk; *host=1; }
void XPLMEnableFeature(const char*,int) {}
XPLMPluginID XPLMGetMyID() { return 1; }
void XPLMGetPluginInfo(XPLMPluginID,char*,char* path,char*,char*) { std::strcpy(path,mock::binary.c_str()); }
void XPLMGetSystemPath(char* path) { std::strcpy(path,"/"); }
void XPLMWindowSetURL(XPLMWindowID,const char* url) { mock::lastURL=url; }
void XPLMWindowAddBrowserFunction(XPLMWindowID,const char*,XPLMBrowserCallback_f callback,void*) { mock::retry=callback; }
const char* XPLMReturnString(const char* value) { return value; } // Double only: SDK allocates this in the real host.
void* XPLMFindSymbol(const char* name) {
    if(!mock::browser) return nullptr;
    if(std::string(name)=="XPLMWindowSetURL") return reinterpret_cast<void*>(&XPLMWindowSetURL);
    if(std::string(name)=="XPLMWindowAddBrowserFunction") return reinterpret_cast<void*>(&XPLMWindowAddBrowserFunction);
    return reinterpret_cast<void*>(&XPLMReturnString);
}
XPLMCommandRef XPLMCreateCommand(const char* name,const char*) { return &mock::refs[name]; }
void XPLMRegisterCommandHandler(XPLMCommandRef,XPLMCommandCallback_f,int,void*) { mock::handlers++; }
void XPLMUnregisterCommandHandler(XPLMCommandRef,XPLMCommandCallback_f,int,void*) { mock::handlers--; }
void XPLMGetScreenBoundsGlobal(int* left,int* top,int* right,int* bottom) { *left=1920; *top=1080; *right=3840; *bottom=0; }
XPLMWindowID XPLMCreateWindowEx(XPLMCreateWindow_t* p) {
    if(mock::failWindow) return nullptr;
    mock::params=*p; mock::windows++; mock::visible=p->visible;
    return &mock::windows;
}
void XPLMDestroyWindow(XPLMWindowID) { mock::windows--; }
void XPLMSetWindowTitle(XPLMWindowID,const char*) {}
void XPLMSetWindowResizingLimits(XPLMWindowID,int,int,int,int) {}
void XPLMSetWindowIsVisible(XPLMWindowID,int visible) { mock::visible=visible; }
int XPLMGetWindowIsVisible(XPLMWindowID) { return mock::visible; }
void XPLMBringWindowToFront(XPLMWindowID) {}
void XPLMTakeKeyboardFocus(XPLMWindowID w) { mock::focused=w; }
int XPLMHasKeyboardFocus(XPLMWindowID w) { return mock::focused==w; }
XPLMMenuID XPLMFindPluginsMenu() { return &mock::menus; }
int XPLMAppendMenuItem(XPLMMenuID,const char*,void*,int) { return 0; }
XPLMMenuID XPLMCreateMenu(const char*,XPLMMenuID,int,XPLMMenuHandler_f,void*) { mock::menus++; return &mock::menus; }
void XPLMDestroyMenu(XPLMMenuID) { mock::menus--; }
void XPLMRemoveMenuItem(XPLMMenuID,int) {}
void XPLMRegisterFlightLoopCallback(XPLMFlightLoop_f,float,void*) { mock::loops++; }
void XPLMUnregisterFlightLoopCallback(XPLMFlightLoop_f,void*) { mock::loops--; }
}
int main(int argc,char** argv) {
    assert(argc==2);
    mock::binary=std::string(argv[1])+"/lin_x64/BMAirMissions.xpl";
    char name[256]{},sig[256]{},desc[256]{};
    mock::xp=12430; assert(!XPluginStart(name,sig,desc));
    mock::xp=12441; mock::browser=false; assert(!XPluginStart(name,sig,desc));
    mock::browser=true; assert(XPluginStart(name,sig,desc));
    assert(mock::handlers==3);
    assert(XPluginEnable()); assert(XPluginEnable()); assert(mock::loops==1 && mock::menus==1);
    mock::failWindow=true; open(); assert(!window && mock::windows==0);
    mock::failWindow=false; open();
    assert(mock::windows==1 && mock::visible && mock::focused==window);
    assert(mock::params.contentType==xplm_WindowContentTypeBrowser);
    assert(mock::params.decorateAsFloatingWindow==xplm_WindowDecorationRoundRectangle);
    assert(mock::params.left>=1920 && mock::params.right<=3840);
    assert(mock::lastURL=="http://127.0.0.1:3000/cockpit");
    command(commands[0],xplm_CommandBegin,nullptr);
    assert(!mock::visible && !mock::focused);
    command(commands[2],xplm_CommandBegin,nullptr);
    assert(mock::lastURL=="http://127.0.0.1:3000/?cockpit=full" && mock::windows==1);
    failed(window,mock::lastURL.c_str(),"connection refused",nullptr);
    update(0,0,0,nullptr); assert(mock::lastURL==offlineURL);
    failed(window,offlineURL.c_str(),"file error",nullptr);
    update(0,0,0,nullptr); assert(!showOffline); // No error-page loop.
    assert(std::string(mock::retry(window,"null",nullptr))=="null");
    update(0,0,0,nullptr); assert(mock::lastURL=="http://127.0.0.1:3000/cockpit");
    mock::focused=reinterpret_cast<void*>(intptr_t(99));
    mock::visible=false; update(0,0,0,nullptr);
    assert(mock::focused==reinterpret_cast<void*>(intptr_t(99))); // Do not steal another window's focus.
    XPluginDisable(); XPluginDisable(); assert(mock::windows==0 && mock::loops==0 && mock::menus==0);
    assert(XPluginEnable()); open(); XPluginStop();
    assert(mock::windows==0 && mock::loops==0 && mock::handlers==0 && !mock::focused);
    std::cout<<"BM Air Missions: janela, menus, callbacks de navegador e limpeza OK (doubles)\n";
}
