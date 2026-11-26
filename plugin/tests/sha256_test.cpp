#include "sha256.hpp"
#include <cassert>
#include <iostream>
#include <sstream>
int main(int argc,char** argv){
    if(argc==2){std::cout<<bmair::sha256File(argv[1])<<'\n';return 0;}
    const auto hash=[](const std::string& value){std::istringstream input(value);return bmair::sha256(input);};
    assert(hash("")=="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert(hash("abc")=="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert(hash("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")=="248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    assert(hash(std::string(1000000,'a'))=="cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    std::istringstream failed;failed.setstate(std::ios::badbit);assert(bmair::sha256(failed)=="-");
    std::cout<<"SHA-256: empty, abc, two-block padding, million bytes and read failure passed\n";
}
