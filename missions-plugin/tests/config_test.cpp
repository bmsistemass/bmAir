#include "../src/config.hpp"
#include <cassert>
#include <iostream>
using namespace bmair::missions;
int main() {
    assert(parsePort("3000\n")==3000); assert(parsePort(" 65535 ")==65535);
    for(const auto* value:{"","0","65536","-1","3000/","http://localhost:3000","30 00"}) {
        bool rejected=false; try { parsePort(value); } catch(const std::exception&) { rejected=true; }
        assert(rejected);
    }
    assert(backendURL(3000)=="http://127.0.0.1:3000/cockpit");
    assert(backendURL(4000,true)=="http://127.0.0.1:4000/?cockpit=full");
    assert(fileURL("/tmp/X-Plane 12/a#b.html")=="file:///tmp/X-Plane%2012/a%23b.html");
    std::cout<<"BM Air Missions: configuracao e URLs OK\n";
}
