#pragma once
#include <array>
#include <charconv>
#include <cstdint>
#include <sstream>
#include <string>
#include <vector>

#include "profile.generated.hpp"

namespace bmair {
inline std::string hex(const std::string& s) { if(s.empty()) return "-"; const char* h="0123456789abcdef";std::string out;for(unsigned char c:s){out+=h[c>>4];out+=h[c&15];}return out; }
inline bool unhex(const std::string& s,std::string& out){out.clear();if(s=="-")return true;if(s.size()>1024||s.size()%2)return false;for(size_t i=0;i<s.size();i+=2){unsigned n=0;auto r=std::from_chars(s.data()+i,s.data()+i+2,n,16);if(r.ec!=std::errc()||r.ptr!=s.data()+i+2||n==0)return false;out+=static_cast<char>(n);}return true;}
inline bool number(const std::string& s,uint64_t& n){auto r=std::from_chars(s.data(),s.data()+s.size(),n);return !s.empty()&&r.ec==std::errc()&&r.ptr==s.data()+s.size()&&n<=9007199254740991ULL;}
inline bool identifier(const std::string& s){if(s.empty()||s.size()>64)return false;for(unsigned char c:s)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='-'||c=='_'))return false;return true;}
inline const AircraftVisualProfile* visualProfile(const std::string& id){for(const auto& p:visualProfiles)if(id==p.id)return &p;return nullptr;}
inline const AircraftVisualProfile* aircraftVisualProfile(const std::string& path,const std::string& hash){for(const auto& p:visualProfiles)if(path==p.path&&hash==p.hash)return &p;return nullptr;}
struct Command { std::string career,mission;uint64_t revision=0;unsigned mask=0,limit=1;bool enabled=false;std::string profileId=profile; };
// STATE 1 nonce career revision missionHex profile pathHex hash mask enabled limit
inline bool parse(const std::string& packet,const std::string& nonce,Command& cmd){
 if(packet.size()>2048) { return false; }
 std::istringstream input(packet);std::vector<std::string> p;std::string token;while(input>>token)p.push_back(token);
 if(p.size()!=12||p[0]!="STATE"||p[1]!="1"||p[2]!=nonce||!identifier(p[3]))return false;
 const auto* selected=visualProfile(p[6]);if(!selected||p[8]!=selected->hash)return false;
 std::string path,mission;if(!unhex(p[5],mission)||!unhex(p[7],path)||path!=selected->path||(!mission.empty()&&!identifier(mission)))return false;
 uint64_t revision,mask,enabled,limit;if(!number(p[4],revision)||!number(p[9],mask)||mask>((1u<<selected->seatCount)-1)||!number(p[10],enabled)||enabled>1||!number(p[11],limit)||(limit!=1&&limit!=3&&limit!=5))return false;
 if(limit>selected->seatCount)return false;
 if((mask&&!identifier(mission))||(!enabled&&mask))return false;
 cmd={p[3],mission,revision,static_cast<unsigned>(mask),static_cast<unsigned>(limit),enabled==1,p[6]};return true;
}
inline unsigned visualMask(const Command& c){if(!c.enabled)return 0;unsigned result=0,count=0;const auto* selected=visualProfile(c.profileId);if(!selected)return 0;for(unsigned i=0;i<selected->seatCount&&count<c.limit;i++)if(c.mask&(1u<<i)){result|=1u<<i;++count;}return result;}
inline bool same(const Command& a,const Command& b){return a.profileId==b.profileId&&a.career==b.career&&a.revision==b.revision&&a.mission==b.mission&&a.mask==b.mask&&a.limit==b.limit&&a.enabled==b.enabled;}
}
