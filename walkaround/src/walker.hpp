#pragma once
#include <algorithm>
#include <cmath>

namespace bmair::walk {
constexpr double pi = 3.14159265358979323846;
struct Position { double x=0, y=0, z=0; float heading=0, pitch=0; };
struct Input {
    bool forward=false, back=false, left=false, right=false;
    bool lookLeft=false, lookRight=false, lookUp=false, lookDown=false;
    bool fast=false, crouch=false;
};
inline bool canWalk(bool onGround, float speed, bool replay) {
    return onGround && std::isfinite(speed) && speed >= 0 && speed < 0.5f && !replay;
}
inline float wrap(float degrees) {
    degrees=std::fmod(degrees,360.f);
    return degrees<0 ? degrees+360.f : degrees;
}
// 100% = 0.15 degrees per SDK desktop boxel. Mouse displacement already
// measures movement, so applying it must not depend on frame duration.
constexpr float mouseSensitivity = 1.50f;
constexpr float mouseDegreesPerBoxel = 0.15f * mouseSensitivity;
class MouseLook {
    bool initialized=false;
    int lastX=0, lastY=0;
public:
    void reset() { initialized=false; }
    Position sample(Position p,int x,int y,bool accept) {
        const double dx=double(x)-lastX, dy=double(y)-lastY;
        const bool apply=initialized && accept;
        lastX=x; lastY=y;
        initialized=accept;
        if(apply) {
            p.heading=wrap(p.heading+float(dx*mouseDegreesPerBoxel));
            p.pitch=std::clamp(p.pitch+float(dy*mouseDegreesPerBoxel),-80.f,80.f);
        }
        return p;
    }
};
inline double eyeHeight(const Input& input) { return input.crouch ? 1.05 : 1.70; }
inline Position advance(Position p, const Input& input, double elapsed) {
    // Cap the step after a stall/menu so returning to the sim cannot teleport us.
    const double dt=std::isfinite(elapsed) ? std::clamp(elapsed,0.0,0.1) : 0;
    p.heading=wrap(p.heading+float((int(input.lookRight)-int(input.lookLeft))*75*dt));
    p.pitch=std::clamp(p.pitch+float((int(input.lookUp)-int(input.lookDown))*60*dt),-80.f,80.f);
    double forward=int(input.forward)-int(input.back), right=int(input.right)-int(input.left);
    const double length=std::hypot(forward,right);
    if(length>0) { forward/=length; right/=length; }
    const double speed=input.crouch ? 0.8 : (input.fast ? 3.0 : 1.4);
    const double heading=p.heading*pi/180;
    p.x+=(std::sin(heading)*forward+std::cos(heading)*right)*speed*dt;
    p.z+=(-std::cos(heading)*forward+std::sin(heading)*right)*speed*dt;
    return p;
}
// Reject missing terrain, water, steep slopes, and sudden ledges. This is terrain
// following, not collision detection against aircraft, buildings or cabin floors.
inline bool usableGround(bool hit, bool wet, double y, double normalY, double previousY, bool entering) {
    return hit && !wet && std::isfinite(y) && std::isfinite(normalY) && normalY>=0.65 &&
        (entering || std::abs(y-previousY)<=0.45);
}
}
