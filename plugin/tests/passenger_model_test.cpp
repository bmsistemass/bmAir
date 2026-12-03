#include "passenger-model.hpp"
#include <cassert>
#include <iostream>
#include <fstream>
#include <unistd.h>
int main(int argc,char** argv){
 using namespace bmair;namespace fs=std::filesystem;
 if(argc==3){const auto models=choosePassengerAppearances(argv[1],argv[2],true);for(const auto& model:models)std::cout<<model.id<<" | "<<model.reason<<" | "<<model.path<<'\n';return models.front().aircraftNative?0:2;}
 char pattern[]="/tmp/bmair-model.XXXXXX";const auto temp=mkdtemp(pattern);assert(temp);const fs::path root=temp;
 const auto plugin=root/"plugin",acf=root/aircraft,plane=acf.parent_path(),pilot=plane/nativeModelPath;
 fs::create_directories(plugin/"assets");fs::create_directories(pilot.parent_path());
 const auto put=[](const fs::path& path,const std::string& text){std::ofstream out(path);out<<text;assert(out.good());};
 put(pilot,"native object fixture");put(pilot.parent_path()/"pilot.dds","texture fixture");put(pilot.parent_path()/"pilot_NRM.png","normal fixture");
 const auto hash=sha256File(pilot.string());
 const auto select=[&](bool compatible=true){return choosePassengerModel(plugin.string(),(plane/"plane.acf").string(),compatible,hash);};
 assert(select().aircraftNative&&select().path==pilot.string());
 assert(!select(false).aircraftNative);
 assert(!choosePassengerModel(plugin.string(),(plane/"plane.acf").string(),true,"wrong-hash").aircraftNative);
 fs::remove(pilot.parent_path()/"pilot.dds");assert(!select().aircraftNative);
 put(pilot.parent_path()/"pilot.png","texture fixture");assert(select().aircraftNative);
 fs::remove(pilot.parent_path()/"pilot_NRM.png");assert(!select().aircraftNative);
 put(pilot.parent_path()/"pilot_NRM.png","normal fixture");
 put(plugin/"assets/source.json","{}");assert(!select().aircraftNative&&select().reason=="custom-assets");
 put(plugin/"simple-model.mode","");assert(!select().aircraftNative&&select().reason=="simple-model.mode");
 fs::remove(plugin/"simple-model.mode");fs::remove(plugin/"assets/source.json");
 std::array<NativeAppearanceSpec,3> specs{{
  {"alpha","people/a/person.obj",hash.c_str(),{0.f,0.f,0.f},"color.png","normal.png"},
  {"beta","people/b/person.obj",hash.c_str(),{.1f,.2f,.3f},"color.png","normal.png"},
  {"gamma","people/c/person.obj",hash.c_str(),{.2f,.3f,.4f},"color.png","normal.png"}
 }};
 for(const auto& spec:specs){const auto p=root/spec.path;fs::create_directories(p.parent_path());put(p,"native object fixture");put(p.parent_path()/spec.texture,"fixture");put(p.parent_path()/spec.normal,"fixture");}
 auto catalog=choosePassengerAppearances(plugin.string(),acf.string(),true,hash,specs);assert(catalog.size()==3);
 const auto a=appearanceForSeat(catalog,"career","CE-001",0).id,b=appearanceForSeat(catalog,"career","CE-001",1).id,c=appearanceForSeat(catalog,"career","CE-001",2).id;
 assert(a!=b&&a!=c&&b!=c);assert(appearanceForSeat(catalog,"career","CE-001",0).id==a);
 put(root/specs[1].path,"modified object");catalog=choosePassengerAppearances(plugin.string(),acf.string(),true,hash,specs);
 assert(catalog.size()==3);assert(catalog[0].id=="alpha"&&catalog[1].id=="gamma"&&catalog[2].id=="cessna-native");
 const auto bonanza=root/"Aircraft/Mods/Bonanza V35/MP_A36.acf";
 const auto bonanzaBase=choosePassengerModel(plugin.string(),bonanza.string(),true,hash);
 assert(bonanzaBase.aircraftNative&&bonanzaBase.path==pilot.string());
 const auto bonanzaCatalog=choosePassengerAppearances(plugin.string(),bonanza.string(),true,hash,specs);
 assert(bonanzaCatalog.size()==3&&bonanzaCatalog[0].id=="alpha");
 put(plugin/"simple-model.mode","");catalog=choosePassengerAppearances(plugin.string(),acf.string(),true,hash,specs);assert(catalog.size()==1&&!catalog[0].aircraftNative);
 fs::remove_all(root);
 std::cout<<"Passenger model: native file/hash/textures, custom priority, three distinct stable appearances and missing-variant fallback passed\n";
}
