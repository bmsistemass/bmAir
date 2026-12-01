#pragma once
#include <charconv>
#include <stdexcept>
#include <string>
#include <string_view>

namespace bmair::missions {
inline int parsePort(std::string_view value) {
    const auto first=value.find_first_not_of(" \t\r\n");
    if(first==std::string_view::npos) throw std::runtime_error("backend-port.txt vazio");
    value=value.substr(first,value.find_last_not_of(" \t\r\n")-first+1);
    int port=0;
    const auto result=std::from_chars(value.data(),value.data()+value.size(),port);
    if(result.ec!=std::errc{} || result.ptr!=value.data()+value.size() || port<1 || port>65535)
        throw std::runtime_error("backend-port.txt deve conter uma porta entre 1 e 65535");
    return port;
}
inline std::string backendURL(int port,bool full=false) {
    return "http://127.0.0.1:"+std::to_string(port)+(full ? "/?cockpit=full" : "/cockpit");
}
inline std::string fileURL(const std::string& path) {
    std::string result="file://";
    constexpr char hex[]="0123456789ABCDEF";
    for(unsigned char c:path) {
        if((c>='a' && c<='z') || (c>='A' && c<='Z') || (c>='0' && c<='9') ||
            c=='/' || c=='-' || c=='_' || c=='.' || c=='~') result+=char(c);
        else { result+='%'; result+=hex[c>>4]; result+=hex[c&15]; }
    }
    return result;
}
}
