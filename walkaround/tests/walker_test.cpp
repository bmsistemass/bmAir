#include "../src/walker.hpp"
#include <cassert>
#include <iostream>
#include <limits>
using namespace bmair::walk;
bool near(double a,double b) { return std::abs(a-b)<1e-5; }
int main() {
    const float nan=std::numeric_limits<float>::quiet_NaN();
    assert(canWalk(true,0,false));
    assert(!canWalk(false,0,false)); assert(!canWalk(true,0,true));
    assert(!canWalk(true,0.5f,false)); assert(!canWalk(true,nan,false));
    Input input; input.forward=true;
    auto north=advance({},input,0.1);
    assert(near(north.x,0) && near(north.z,-0.14));
    auto east=advance({0,0,0,90,0},input,0.1);
    assert(near(east.x,0.14) && near(east.z,0));
    input.right=true;
    const auto diagonal=advance({},input,0.1);
    assert(near(std::hypot(diagonal.x,diagonal.z),0.14));
    assert(near(advance({},input,50).z,diagonal.z));
    assert(near(advance({},input,nan).z,0));
    input={}; input.lookRight=true; input.lookUp=true;
    auto p=advance({0,0,0,359,79},input,0.1);
    assert(near(p.heading,6.5) && near(p.pitch,80));
    MouseLook mouse;
    p=mouse.sample({},-500,200,true); assert(near(p.heading,0));
    p=mouse.sample(p,-400,240,true);
    assert(near(p.heading,22.5) && near(p.pitch,9));
    p=mouse.sample(p,-600,200,true);
    assert(near(p.heading,337.5) && near(p.pitch,0));
    p=mouse.sample(p,-600,5000,true); assert(p.pitch==80);
    p=mouse.sample(p,-600,-5000,true); assert(p.pitch==-80);
    mouse.reset(); p=mouse.sample(p,1500,1500,true);
    assert(near(p.heading,337.5) && p.pitch==-80);
    p=mouse.sample(p,2500,2500,false);
    p=mouse.sample(p,1500,1500,true); assert(near(p.heading,337.5));
    // A single 200-boxel movement and two 100-boxel movements give the same turn.
    MouseLook once, twice;
    auto a=once.sample({},0,0,true), b=twice.sample({},0,0,true);
    a=once.sample(a,200,0,true);
    b=twice.sample(b,100,0,true); b=twice.sample(b,200,0,true);
    assert(near(a.heading,b.heading));
    assert(usableGround(true,false,10,1,10,false));
    assert(!usableGround(false,false,10,1,10,false));
    assert(!usableGround(true,true,10,1,10,false));
    assert(!usableGround(true,false,11,1,10,false));
    assert(!usableGround(true,false,10,0.5,10,false));
    assert(!usableGround(true,false,nan,1,10,true));
    assert(usableGround(true,false,50,1,10,true));
    std::cout<<"Walkaround: movimento, limites de tempo e terreno OK\n";
}
