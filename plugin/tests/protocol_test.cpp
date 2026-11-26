#include "protocol.hpp"
#include <cassert>
#include <iostream>
int main(){using namespace bmair;Command c;
 auto packet=std::string("STATE 1 abc career1 12 ")+hex("CE-001")+" "+profile+" "+hex(aircraft)+" "+acfHash+" 7 1 1";
 assert(parse(packet,"abc",c));assert(c.mask==7&&visualMask(c)==1&&c.mission=="CE-001");
 assert(!parse(packet,"wrong",c));assert(!parse(packet+" extra","abc",c));
 auto bad=packet;bad.replace(bad.find("7 1 1"),5,"8 1 1");assert(!parse(bad,"abc",c));
 bad=packet;bad.replace(6,1,"2");assert(!parse(bad,"abc",c));
 std::string out;assert(!unhex("gg",out));assert(!unhex("a",out));assert(!unhex("00",out));assert(!identifier("CE 01"));
 assert(parse(packet,"abc",c));Command repeat=c;assert(same(c,repeat));repeat.limit=3;assert(visualMask(repeat)==7);assert(!same(c,repeat));
 std::cout<<"Native protocol: version, nonce, aircraft, revision, mask, seat limit and idempotence checks passed\n";
}
