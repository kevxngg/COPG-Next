#include <cstdio>
#if __has_include("environment_profile.hpp")
#include "environment_profile.hpp"
#include <cassert>
int main() {
  using nlohmann::json;
  assert(copg::environmentPackage("com.example.probe:remote")=="com.example.probe");
  assert(copg::environmentPackage("com.example.*").empty());
  assert(copg::environmentPackage("com.example.probe.control")!="com.example.probe");
  assert(copg::normalizeEnvironment(json::object()).empty());
  auto sim=json::parse(R"({"sim":{"enabled":true,"operator":"00101","carrier":"Test","country":"es"}})");
  auto parsed=copg::normalizeEnvironment(sim);assert(parsed["sim"]["operator"]=="00101");
  sim["sim"]["carrier"]="Bad,Carrier";assert(copg::normalizeEnvironment(sim).empty());
  sim["sim"]["carrier"]="Test";sim["sim"]["enabled"]="true";assert(copg::normalizeEnvironment(sim).empty());
  auto loc=json::parse(R"({"location":{"enabled":true,"latitude":40.4168,"longitude":-3.7038,"altitude":667,"accuracy":5,"interval_ms":1000}})");
  assert(!copg::normalizeEnvironment(loc).empty());
  loc["location"]["latitude"]=91;assert(copg::normalizeEnvironment(loc).empty());
  loc["location"]["latitude"]=0;loc["location"]["accuracy"]=-1;assert(copg::normalizeEnvironment(loc).empty());
  loc["location"]["enabled"]=false;assert(copg::normalizeEnvironment(loc).empty());
  assert(copg::replaceActiveSlots("Old,,Other", "12345,,67890", "New")=="New,,New");
  assert(copg::replaceActiveSlots("Old\\,Carrier,", "12345,", "New")=="New,");
  assert(copg::replaceActiveSlots("", "12345,", "New")=="New,");
  puts("PASS native environment validation, exact isolation and slot encoding");
}
#else
int main(){puts("FAIL: native environment parser missing");return 1;}
#endif
