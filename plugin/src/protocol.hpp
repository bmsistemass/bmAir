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
struct Command { std::string career,mission;uint64_t revision=0;unsigned mask=0,limit=1;bool enabled=false; };
// STATE 1 nonce career revision missionHex profile pathHex hash mask enabled limit
inline bool parse(const std::string& packet,const std::string& nonce,Command& cmd){
 if(packet.size()>2048) { return false; }
 std::istringstream input(packet);std::vector<std::string> p;std::string token;while(input>>token)p.push_back(token);
 if(p.size()!=12||p[0]!="STATE"||p[1]!="1"||p[2]!=nonce||!identifier(p[3])||p[6]!=profile||p[8]!=acfHash)return false;
 std::string path,mission;if(!unhex(p[5],mission)||!unhex(p[7],path)||path!=aircraft||(!mission.empty()&&!identifier(mission)))return false;
 uint64_t revision,mask,enabled,limit;if(!number(p[4],revision)||!number(p[9],mask)||mask>7||!number(p[10],enabled)||enabled>1||!number(p[11],limit)||(limit!=1&&limit!=3))return false;
 if((mask&&!identifier(mission))||(!enabled&&mask))return false;
 cmd={p[3],mission,revision,static_cast<unsigned>(mask),static_cast<unsigned>(limit),enabled==1};return true;
}
inline unsigned visualMask(const Command& c){if(!c.enabled)return 0;if(c.limit==3)return c.mask;for(unsigned i=0;i<3;i++)if(c.mask&(1u<<i))return 1u<<i;return 0;}
inline bool same(const Command& a,const Command& b){return a.career==b.career&&a.revision==b.revision&&a.mission==b.mission&&a.mask==b.mask&&a.limit==b.limit&&a.enabled==b.enabled;}
}
