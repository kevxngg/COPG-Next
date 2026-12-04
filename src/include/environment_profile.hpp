#pragma once
#include "json.hpp"
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace copg {
inline bool validEnvironmentPackage(const std::string& s) {
    if (s.empty() || s.size()>255) return false;
    bool start=true, dot=false;
    for (unsigned char c:s) {
        if(c=='.') {if(start)return false;start=true;dot=true;continue;}
        bool letter=(c>='a'&&c<='z')||(c>='A'&&c<='Z')||c=='_';
        if(!letter && (start || c<'0' || c>'9'))return false;
        start=false;
    }
    return dot && !start;
}
inline std::string environmentPackage(const std::string& process) {
    auto end=process.find(':');auto p=process.substr(0,end);
    return validEnvironmentPackage(p) ? p : std::string();
}
inline nlohmann::json normalizeEnvironment(const nlohmann::json& raw) {
    using nlohmann::json;json out=json::object();
    if(!raw.is_object())return out;
    try {
        for(const char* key:{"sim","location","region"}) {
            if(!raw.contains(key))continue;
            const auto& g=raw.at(key);
            if(!g.is_object() || (g.contains("enabled")&&!g.at("enabled").is_boolean()))return json::object();
            if(!g.value("enabled",false))continue;
            json clean={{"enabled",true}};
            if(std::string(key)=="sim") {
                auto op=g.at("operator").get<std::string>(), carrier=g.at("carrier").get<std::string>(), country=g.at("country").get<std::string>();
                if((op.size()!=5&&op.size()!=6)||!std::all_of(op.begin(),op.end(),[](char c){return c>='0'&&c<='9';}))return json::object();
                if(carrier.empty()||carrier.size()>24)return json::object();
                for(unsigned char c:carrier)if(c<32||c==','||c=='\\')return json::object();
                if(country.size()!=2)return json::object();
                for(char& c:country){if(c>='A'&&c<='Z')c+=32;if(c<'a'||c>'z')return json::object();}
                clean["operator"]=op;clean["carrier"]=carrier;clean["country"]=country;
                if(g.contains("virtual_if_absent")&&!g["virtual_if_absent"].is_boolean())return json::object();
                clean["virtual_if_absent"]=g.value("virtual_if_absent",true);
            } else if(std::string(key)=="location") {
                for(const auto& field: {"latitude","longitude","altitude","accuracy","interval_ms"}) {
                    if(!g.contains(field)||!g.at(field).is_number())return json::object();
                    double n=g.at(field).get<double>();if(!std::isfinite(n))return json::object();clean[field]=n;
                }
                double lat=clean["latitude"],lon=clean["longitude"],alt=clean["altitude"],acc=clean["accuracy"],interval=clean["interval_ms"];
                if(std::abs(lat)>90||std::abs(lon)>180||alt< -10000||alt>100000||acc<1||acc>100000||interval<1000||interval>3600000||std::floor(interval)!=interval)return json::object();
                clean["interval_ms"]=static_cast<int64_t>(interval);
            } else {
                auto locale=g.at("locale").get<std::string>(), zone=g.at("timezone").get<std::string>();
                if(locale.empty()||locale.size()>63||zone.empty()||zone.size()>80)return json::object();
                for(unsigned char c:locale)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='-'))return json::object();
                for(unsigned char c:zone)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='_'||c=='/'||c=='+'||c=='-'||c=='.'))return json::object();
                clean["locale"]=locale;clean["timezone"]=zone;
            }
            out[key]=clean;
        }
    }catch(...){return json::object();}
    return out;
}
// Keep existing escaped list elements intact, including absent SIM slots.
inline std::vector<std::string> encodedSlots(const std::string& s) {
    std::vector<std::string> out;std::string item;bool escape=false;
    for(char c:s){if(c==','&&!escape){out.push_back(item);item.clear();}else item+=c;escape=(c=='\\'&&!escape);}
    out.push_back(item);return out;
}
inline std::string replaceActiveSlots(const std::string& current,const std::string& numeric,const std::string& fake) {
    auto slots=encodedSlots(current),active=encodedSlots(numeric);slots.resize(std::max(slots.size(),active.size()));
    for(size_t i=0;i<active.size();i++)if(!active[i].empty())slots[i]=fake;
    std::string out;for(size_t i=0;i<slots.size();i++){if(i)out+=',';out+=slots[i];}return out;
}
}
