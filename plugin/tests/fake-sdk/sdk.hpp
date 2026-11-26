#pragma once
// Test doubles ONLY. Not an SDK distribution, never used by build.sh/CMake.
// Surface signatures follow the documented official SDK. This cannot validate ABI.
#define PLUGIN_API extern "C"
using XPLMPluginID=int;
using XPLMObjectRef=void*;
using XPLMInstanceRef=void*;
using XPLMFlightLoopID=void*;
using XPLMDataRef=void*;
constexpr int XPLM_MSG_PLANE_LOADED=102;
constexpr int xplm_FlightLoop_Phase_AfterFlightModel=1;
constexpr int xplm_CoordSpace_AircraftInterior=1;
struct XPLMDrawInfo_t {int structSize;float x,y,z,pitch,heading,roll;};
struct XPLMInstanceObject_t {XPLMObjectRef object;float x,y,z,pitch,heading,roll;};
struct XPLMCreateInstance_t {int structSize;const XPLMInstanceObject_t* objects;int objectCount;const char** datarefs;int coordinateSpace;int aircraftIndex;int autoShift;};
struct XPLMCreateFlightLoop_t {int structSize;int phase;float(*callbackFunc)(float,float,int,void*);void* refcon;};
void XPLMGetVersions(int*,int*,int*);
void XPLMGetPluginInfo(int,char*,char*,char*,char*);
int XPLMGetMyID();
void XPLMGetSystemPath(char*);
void XPLMGetNthAircraftModel(int,char*,char*);
XPLMDataRef XPLMFindDataRef(const char*);
int XPLMGetDatai(XPLMDataRef);
float XPLMGetDataf(XPLMDataRef);
void XPLMLoadObjectAsync(const char*,void(*)(XPLMObjectRef,void*),void*);
void XPLMUnloadObject(XPLMObjectRef);
XPLMInstanceRef XPLMCreateInstanceEx(const XPLMCreateInstance_t*);
void XPLMDestroyInstance(XPLMInstanceRef);
void XPLMInstanceSetPosition(XPLMInstanceRef,const XPLMDrawInfo_t*,const float*);
XPLMFlightLoopID XPLMCreateFlightLoop(XPLMCreateFlightLoop_t*);
void XPLMScheduleFlightLoop(XPLMFlightLoopID,float,int);
void XPLMDestroyFlightLoop(XPLMFlightLoopID);

void XPLMDebugString(const char*);
