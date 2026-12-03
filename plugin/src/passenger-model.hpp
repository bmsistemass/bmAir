#pragma once
#include "profile.generated.hpp"
#include "sha256.hpp"
#include <filesystem>
#include <string>
#include <vector>
#include <cstdint>

namespace bmair {
struct PassengerModel {
    std::string path;
    bool aircraftNative=false;
    std::string reason;
    Seat origin=nativeModelOrigin;
    std::string id="cessna-native";
    std::string fallbackPath;
};
inline PassengerModel bundledPassenger(const std::string& pluginRoot,const std::string& reason){
    return {(std::filesystem::path(pluginRoot)/"assets/seated-passenger.obj").string(),false,reason,{},"bundled",""};
}
inline std::filesystem::path installationRoot(const std::string& acfPath){
    auto folder=std::filesystem::path(acfPath).parent_path();
    while(!folder.empty()&&folder!=folder.parent_path()){
        if(folder.filename()=="Aircraft")return folder.parent_path();
        folder=folder.parent_path();
    }
    return {};
}
// Worker thread only: inspect local resources, never copy aircraft art or call SDK.
inline PassengerModel choosePassengerModel(const std::string& pluginRoot,const std::string& acfPath,bool compatible,
                                           const std::string& expectedNativeHash=nativeModelHash){
    namespace fs=std::filesystem;
    const auto regular=[](const fs::path& path){std::error_code error;return fs::is_regular_file(path,error);};
    if(regular(fs::path(pluginRoot)/"simple-model.mode"))return bundledPassenger(pluginRoot,"simple-model.mode");
    // A deliberately imported model takes priority over the built-in C172 person.
    if(regular(fs::path(pluginRoot)/"assets/source.json"))return bundledPassenger(pluginRoot,"custom-assets");
    if(!compatible)return bundledPassenger(pluginRoot,"aircraft-not-matched");
    const auto root=installationRoot(acfPath);
    const auto model=root.empty()?fs::path(acfPath).parent_path()/nativeModelPath:(root/aircraft).parent_path()/nativeModelPath;
    const auto folder=model.parent_path();
    if(!regular(model)||(!regular(folder/"pilot.dds")&&!regular(folder/"pilot.png"))||!regular(folder/"pilot_NRM.png"))
        return bundledPassenger(pluginRoot,"native-model-or-texture-missing");
    if(sha256File(model.string())!=expectedNativeHash)return bundledPassenger(pluginRoot,"native-model-hash-mismatch");
    return {model.string(),true,"verified-c172-native",nativeModelOrigin,"cessna-native",""};
}
inline std::vector<PassengerModel> choosePassengerAppearances(const std::string& pluginRoot,const std::string& acfPath,bool compatible,
    const std::string& expectedNativeHash=nativeModelHash,const std::array<NativeAppearanceSpec,3>& specs=nativeAppearances){
    namespace fs=std::filesystem;
    const auto base=choosePassengerModel(pluginRoot,acfPath,compatible,expectedNativeHash);
    if(!base.aircraftNative)return {base};
    const auto root=installationRoot(acfPath);
    const auto regular=[](const fs::path& path){std::error_code error;return fs::is_regular_file(path,error);};
    std::vector<PassengerModel> result;
    for(const auto& spec:specs){
        const auto model=root/spec.path;const auto folder=model.parent_path();
        auto texture=folder/spec.texture;auto dds=texture;dds.replace_extension(".dds");
        if(!regular(model)||(!regular(texture)&&!regular(dds))||!regular(folder/spec.normal))continue;
        if(sha256File(model.string())!=spec.hash)continue;
        result.push_back({model.string(),true,"verified-native-appearance",spec.origin,spec.id,base.path});
    }
    if(result.size()<3)result.push_back(base);
    return result;
}
inline const PassengerModel& appearanceForSeat(const std::vector<PassengerModel>& models,const std::string& career,const std::string& mission,unsigned seat){
    // Stable across ACKs, reloads and restarts. Rotate the lineup by manifest;
    // adjacent seats receive different objects whenever the catalog permits it.
    uint32_t seed=2166136261u;
    for(const unsigned char c:career+"/"+mission){seed^=c;seed*=16777619u;}
    return models.at((seed%models.size()+seat)%models.size());
}
}
