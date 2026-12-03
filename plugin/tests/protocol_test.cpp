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
 for(const auto& selected:visualProfiles){
  auto state=std::string("STATE 1 abc career1 13 ")+hex("CE-002")+" "+selected.id+" "+hex(selected.path)+" "+selected.hash+" "+std::to_string((1u<<selected.seatCount)-1)+" 1 "+std::to_string(selected.seatCount);
  assert(parse(state,"abc",c)&&c.profileId==selected.id&&visualMask(c)==((1u<<selected.seatCount)-1));
  c.limit=3;assert(visualMask(c)==7);c.limit=1;assert(visualMask(c)==1);
  auto wrong=state;wrong.replace(wrong.find(selected.hash),64,std::string(64,'0'));assert(!parse(wrong,"abc",c));
  wrong=state;wrong.replace(wrong.find(hex(selected.path)),hex(selected.path).size(),hex("Aircraft/Other.acf"));assert(!parse(wrong,"abc",c));
  if(selected.seatCount==5){wrong=state;wrong.replace(wrong.find("31 1 5"),6,"32 1 5");assert(!parse(wrong,"abc",c));}
 }
 std::cout<<"Native protocol: version, nonce, aircraft, revision, mask, seat limit and idempotence checks passed\n";
}
