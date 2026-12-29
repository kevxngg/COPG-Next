// CPU mounts belong exclusively to a verified, fully specialized app namespace.
#pragma once
#include "profile_compat.hpp"
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/mount.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <sys/syscall.h>
#include <sys/resource.h>
#include <sys/random.h>
#include <sys/xattr.h>
#include <linux/nsfs.h>
#include <linux/memfd.h>
#include <sched.h>
#include <fcntl.h>
#include <poll.h>
#include <time.h>
#include <unistd.h>
#include <cerrno>
#include <cstring>
#include <cstdio>

namespace copg {
constexpr size_t cpuStateSize=4096;
constexpr int cpuPending=1;
constexpr uint32_t cpuProtocol=0x43505535;
// One private-namespace request can carry a CPU profile, a boot ID, or both.
constexpr uint32_t nsCpu=1,nsBoot=2,nsSys=4,nsMem=8;
enum BootMode {bootNone=0,bootStable=1,bootChurn=2,bootFixed=3};
enum CpuPhase {cpuPrepare=0,cpuWait=1,cpuNamespace=2,cpuSetns=3,cpuPropagation=4,cpuBind=5,cpuDone=6,cpuProfile=7,cpuBoot=8};
struct CpuSharedState {int ready;int result;int phase;int sysDone;int sysTotal;};
inline const char* cpuPhaseName(int phase){
    switch(phase){
        case cpuPrepare:return "prepare";case cpuWait:return "wait";case cpuNamespace:return "ns";
        case cpuSetns:return "setns";case cpuPropagation:return "propagation";case cpuBind:return "bind";
        case cpuDone:return "done";case cpuProfile:return "profile";case cpuBoot:return "boot";default:return "unknown";
    }
}
static_assert(__atomic_always_lock_free(sizeof(int),nullptr),"CPU state must be lock-free");
struct CpuNamespaceRequest {
    uint32_t protocol;
    uint32_t target_uid;
    int32_t target_pid;
    uint32_t options;
    uint64_t inherited_namespace;
    char key[41];
    char boot_mode;
    char boot_id[37];
    char package[256];
    char gpu[24];      // kgsl gpu_model text, only with nsSys
    uint32_t ram_gb;   // /proc/meminfo total, only with nsMem
};
constexpr bool validBootUuid(std::string_view v){
    if(v.size()!=36)return false;
    for(size_t i=0;i<36;i++){
        const char c=v[i];
        if(i==8||i==13||i==18||i==23){if(c!='-')return false;}
        else if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))return false;
    }
    return true;
}
// RFC 4122 version 4 layout, lowercase.
inline void formatBootUuid(const uint8_t in[16],char out[37]){
    uint8_t b[16];memcpy(b,in,16);b[6]=static_cast<uint8_t>((b[6]&0x0f)|0x40);b[8]=static_cast<uint8_t>((b[8]&0x3f)|0x80);
    static const char hex[]="0123456789abcdef";size_t o=0;
    for(int i=0;i<16;i++){if(i==4||i==6||i==8||i==10)out[o++]='-';out[o++]=hex[b[i]>>4];out[o++]=hex[b[i]&15];}
    out[o]=0;
}
// Stable per-package boot ID keyed by a device-local secret salt.
inline void deriveBootUuid(std::string_view salt,std::string_view package,char out[37]){
    std::string second(salt);second+="#boot";
    const uint64_t h1=androidIdHash(salt,package),h2=androidIdHash(second,package);
    uint8_t b[16];for(int i=0;i<8;i++){b[i]=static_cast<uint8_t>(h1>>(56-8*i));b[8+i]=static_cast<uint8_t>(h2>>(56-8*i));}
    formatBootUuid(b,out);
}
inline int cpuLoad(const int* value){return __atomic_load_n(value,__ATOMIC_ACQUIRE);}
inline void cpuStore(int* value,int next){__atomic_store_n(value,next,__ATOMIC_RELEASE);}
inline int64_t cpuNowMs(){timespec now{};if(clock_gettime(CLOCK_MONOTONIC,&now))return -1;return int64_t(now.tv_sec)*1000+now.tv_nsec/1000000;}
inline bool cpuPrivateNamespace(uint64_t target,uint64_t inherited,uint64_t companion,uint64_t init){
    return target&&inherited&&companion&&init&&target!=inherited&&target!=companion&&target!=init;
}
// ── /sys: the values an app can read there that name the real chip ──
constexpr int sysMaxCpus=16,sysMaxItems=128;
// They list the real clock steps and no real table of the shown CPU is known: apps get "permission denied"
// (as on phones that do not share them) instead of an invented list.
inline constexpr const char* sysDeniedFiles[]={"scaling_available_frequencies","scaling_boost_frequencies","stats/time_in_state","stats/trans_table"};
constexpr bool validSysText(std::string_view v){
    if(v.empty()||v.size()>23)return false;
    for(char c:v)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')))return false;
    return true;
}
// soc_id (Qualcomm only, 0 = none) and per-core cpuinfo_max_freq (kHz) read on real phones; a chip without a row keeps the real ones.
struct SysChip{std::string_view key;int soc_id;int cores;uint32_t khz[sysMaxCpus];};
inline constexpr SysChip sysChips[]={
    {"sd865",356,8,{1804800,1804800,1804800,1804800,2419200,2419200,2419200,2841600}},
    {"sd888",439,8,{1804800,1804800,1804800,1804800,2419200,2419200,2419200,2841600}},
    {"sd8gen1",457,8,{1785600,1785600,1785600,1785600,2496000,2496000,2496000,2995200}},
    {"sd8plusgen1",530,8,{2016000,2016000,2016000,2016000,2745600,2745600,2745600,3187200}},
    {"sd8gen2",519,8,{2016000,2016000,2016000,2803200,2803200,2803200,2803200,3187200}},
    {"sd8gen3",557,8,{2265600,2265600,3148800,3148800,3148800,2956800,2956800,3302400}},
    {"sd8elite",618,8,{3532800,3532800,3532800,3532800,3532800,3532800,4320000,4320000}},
    {"sd8elite_g5",660,8,{3628800,3628800,3628800,3628800,3628800,3628800,4608000,4608000}},
    {"tensor_g5",0,8,{2246000,2246000,3052000,3052000,3052000,3052000,3052000,3782000}},
    {"dimensity8350",0,8,{2200000,2200000,2200000,2200000,3200000,3200000,3200000,3350000}},
    {"dimensity9400plus",0,8,{2400000,2400000,2400000,2400000,3300000,3300000,3300000,3730000}},
};
constexpr const SysChip* findSysChip(std::string_view key){
    for(const auto& chip:sysChips)if(chip.key==key)return &chip;
    return nullptr;
}
// MIDR_EL1 of each core of a /proc/cpuinfo text, so /sys names the same cores. Returns the core count.
inline int sysMidrs(std::string_view text,uint32_t out[sysMaxCpus]){
    int count=0;uint32_t impl=0,variant=0,part=0;unsigned seen=0;
    for(size_t pos=0;pos<text.size();){
        size_t end=text.find('\n',pos);if(end==std::string_view::npos)end=text.size();
        const std::string_view line=text.substr(pos,end-pos);pos=end+1;
        const size_t colon=line.find(':');if(colon==std::string_view::npos)continue;
        std::string_view name=line.substr(0,colon);
        while(!name.empty()&&(name.back()==' '||name.back()=='\t'))name.remove_suffix(1);
        if(name=="processor"){seen=0;continue;}
        uint32_t value=0;bool digits=false,hex=false;
        for(size_t i=colon+1;i<line.size();i++){
            const char c=line[i];
            if(c=='x'&&!hex){hex=true;value=0;continue;}
            const int d=c>='0'&&c<='9'?c-'0':hex&&c>='a'&&c<='f'?c-'a'+10:-1;
            if(d<0)continue;
            value=value*(hex?16u:10u)+static_cast<uint32_t>(d);digits=true;
        }
        if(!digits)continue;
        if(name=="CPU implementer"){impl=value&0xff;seen|=1;}
        else if(name=="CPU variant"){variant=value&0xf;seen|=2;}
        else if(name=="CPU part"){part=value&0xfff;seen|=4;}
        else if(name=="CPU revision"&&seen==7&&count<sysMaxCpus){out[count++]=impl<<24|variant<<20|0xfu<<16|part<<4|(value&0xf);seen=0;}
    }
    return count;
}
// Last CPU of a related_cpus list ("4 5 6 7"): a cluster takes the clock the chosen chip has at that core.
constexpr int sysLastCpu(std::string_view list){
    int last=-1,value=0;bool digit=false;
    for(char c:list){if(c>='0'&&c<='9'){value=value*10+(c-'0');digit=true;if(value>255)return -1;}else if(digit){last=value;value=0;digit=false;}}
    return digit?value:last;
}
// Kernel total of a phone sold with that much memory: the kernel keeps the rest.
// AppTweaks.java uses the same formula, so both reads agree to the byte.
constexpr uint64_t ramTotalKb(uint32_t gb){return uint64_t(gb)*1024*1024*94/100;}
// Same text with another MemTotal, keeping the kernel's column width. Returns 0 when there is no MemTotal.
inline size_t memInfoWithTotal(std::string_view text,uint64_t total_kb,char* out,size_t capacity){
    constexpr std::string_view name="MemTotal:";
    const size_t at=text.find(name);if(at!=0&&(at==std::string_view::npos||text[at-1]!='\n'))return 0;
    size_t end=text.find('\n',at);if(end==std::string_view::npos)return 0;
    char line[48];const int length=snprintf(line,sizeof(line),"MemTotal:       %8llu kB",static_cast<unsigned long long>(total_kb));
    if(length<=0||at+length+(text.size()-end)>capacity)return 0;
    memcpy(out,text.data(),at);memcpy(out+at,line,length);memcpy(out+at+length,text.data()+end,text.size()-end);
    return at+length+(text.size()-end);
}
struct SysItem{char source[96];char target[96];bool once;};   // once: written for this launch, removed after the bind
struct SysPlan{int count;SysItem item[sysMaxItems];};

inline bool validCpuRequest(const CpuNamespaceRequest& request,const ucred& sender){
    const bool cpu=request.options&nsCpu,boot=request.options&nsBoot,sys=request.options&nsSys,mem=request.options&nsMem;
    // inherited_namespace 0: the app could not stat its own namespace (e.g. a mount-hiding module
    // denies it); the receiver then reads it from the verified sender's /proc entry instead.
    if(request.protocol!=cpuProtocol||(request.options&~(nsCpu|nsBoot|nsSys|nsMem))||!(cpu||boot||sys||mem)||
       request.target_pid<=1||request.target_pid!=sender.pid||sender.uid!=0||
       request.target_uid<10000||request.target_uid>0x7fffffff)return false;
    if(!memchr(request.key,0,sizeof(request.key))||!memchr(request.boot_id,0,sizeof(request.boot_id))||!memchr(request.package,0,sizeof(request.package)))return false;
    if(!memchr(request.gpu,0,sizeof(request.gpu)))return false;
    if(mem?request.ram_gb<1||request.ram_gb>32:request.ram_gb!=0)return false;
    if(sys?(request.gpu[0]?!validSysText(request.gpu):!cpu):request.gpu[0]!=0)return false;
    if(cpu?!validCpuKey(request.key):request.key[0]!=0)return false;
    if(request.package[0]&&!validAppPackage(request.package))return false;
    if(!boot)return request.boot_mode==bootNone&&!request.boot_id[0];
    switch(request.boot_mode){
        case bootStable:return request.package[0]&&!request.boot_id[0];
        case bootChurn:return !request.boot_id[0];
        case bootFixed:return validBootUuid(request.boot_id);
        default:return false;
    }
}
inline int cpuMemfd(){
#ifdef __NR_memfd_create
    return static_cast<int>(syscall(__NR_memfd_create,"copg-cpu",MFD_CLOEXEC|MFD_ALLOW_SEALING));
#else
    errno=ENOSYS;return -1;
#endif
}
inline int cpuPidfd(pid_t pid){
#ifdef __NR_pidfd_open
    return static_cast<int>(syscall(__NR_pidfd_open,pid,0));
#else
    errno=ENOSYS;return -1;
#endif
}
inline bool cpuSharedFile(int fd){
    struct stat file{};const int seals=fcntl(fd,F_GET_SEALS);
    return fstat(fd,&file)==0&&S_ISREG(file.st_mode)&&file.st_size==cpuStateSize&&seals>=0&&
        (seals&(F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL))==(F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL);
}
inline bool cpuSameProfile(int pinned,int reopened){
    struct stat original{},current{};
    return fstat(pinned,&original)==0&&fstat(reopened,&current)==0&&
        S_ISREG(original.st_mode)&&S_ISREG(current.st_mode)&&
        original.st_size>0&&original.st_size<=262144&&current.st_size>0&&current.st_size<=262144&&
        original.st_dev==current.st_dev&&original.st_ino==current.st_ino;
}
inline bool cpuFdPath(int fd,char* out,size_t capacity){
    if(fd<0||!out)return false;
    constexpr char prefix[]="/proc/self/fd/";char digits[10];size_t count=0;unsigned number=static_cast<unsigned>(fd);
    do{digits[count++]=static_cast<char>('0'+number%10);number/=10;}while(number);
    const size_t start=sizeof(prefix)-1;if(capacity<start+count+1)return false;
    memcpy(out,prefix,start);for(size_t i=0;i<count;i++)out[start+i]=digits[count-1-i];out[start+count]=0;
    return true;
}
inline bool cpuTargetNamespace(int fd,uint64_t inherited,uint64_t companion,uint64_t init){
    struct stat target{};return ioctl(fd,NS_GET_NSTYPE)==CLONE_NEWNS&&fstat(fd,&target)==0&&
        cpuPrivateNamespace(target.st_ino,inherited,companion,init);
}
inline bool cpuTaskAlive(int pidfd){pollfd fd{pidfd,POLLIN,0};return poll(&fd,1,0)==0;}
// /proc/<pid> ownership changes for non-dumpable apps; inspect all four kernel UID fields instead.
inline bool cpuStatusUid(const char* status,size_t size,uid_t uid){
    for(size_t i=0;i+5<size;i++)if((i==0||status[i-1]=='\n')&&memcmp(status+i,"Uid:",4)==0){
        size_t pos=i+4;
        for(int field=0;field<4;field++){
            while(pos<size&&(status[pos]==' '||status[pos]=='\t'))pos++;
            if(pos==size||status[pos]<'0'||status[pos]>'9')return false;
            uint64_t value=0;
            while(pos<size&&status[pos]>='0'&&status[pos]<='9'){
                value=value*10+static_cast<unsigned>(status[pos++]-'0');if(value>0x7fffffff)return false;
            }
            if(value!=uid)return false;
            if(pos==size||(status[pos]!=' '&&status[pos]!='\t'&&status[pos]!='\n'))return false;
        }
        return true;
    }
    return false;
}
inline bool cpuTaskUid(int task,uid_t uid){
    int fd=openat(task,"status",O_RDONLY|O_CLOEXEC|O_NOFOLLOW);if(fd<0)return false;
    char data[4096];ssize_t size;do{size=read(fd,data,sizeof(data));}while(size<0&&errno==EINTR);close(fd);
    return size>0&&cpuStatusUid(data,static_cast<size_t>(size),uid);
}
// No allocator, C++ runtime, logging or stdio is used in a child of the threaded companion.
inline pid_t cpuFork(){
#ifdef __NR_fork
    return static_cast<pid_t>(syscall(__NR_fork));
#elif defined(__NR_clone)
    return static_cast<pid_t>(syscall(__NR_clone,SIGCHLD,0,nullptr,nullptr,0));
#else
    errno=ENOSYS;return -1;
#endif
}
inline void cpuCloseOthers(int keepA,int keepB,int keepC,int keepD,unsigned limit){
    int keep[4];int count=0;
    for(int fd:{keepA,keepB,keepC,keepD})if(fd>=0)keep[count++]=fd;
    for(int i=0;i<count;i++)for(int j=i+1;j<count;j++)if(keep[j]<keep[i]){int t=keep[i];keep[i]=keep[j];keep[j]=t;}
    unsigned start=0;
    for(int i=0;i<=count;i++){
        unsigned end=i==count?limit:static_cast<unsigned>(keep[i]);
        if(start<end){
#ifdef __NR_close_range
            if(syscall(__NR_close_range,start,end-1,0)<0)
#endif
                for(unsigned fd=start;fd<end;fd++)close(static_cast<int>(fd));
        }
        start=end+1;
    }
}
inline void cpuNamespaceWorker(const CpuNamespaceRequest& request,CpuSharedState* state,
                               int task,int pidfd,int profile,uint64_t companion,uint64_t init,
                               const char* profilePath,int boot,const char* bootPath,unsigned fdLimit,const SysPlan& plan){
    cpuCloseOthers(task,pidfd,profile,boot,fdLimit);
    cpuStore(&state->phase,cpuWait);
    int result=-ETIMEDOUT;const int64_t start=cpuNowMs();
    if(start<0){cpuStore(&state->result,-EIO);_exit(1);}
    for(;;){
        const int64_t now=cpuNowMs();if(now<start||now-start>=5000)break;
        if(!cpuTaskAlive(pidfd)){result=-ESRCH;break;}
        if(cpuLoad(&state->ready)<0){result=-ECANCELED;break;}
        if(cpuLoad(&state->ready)==1&&cpuTaskUid(task,request.target_uid)){
            cpuStore(&state->phase,cpuNamespace);
            int ns=openat(task,"ns/mnt",O_RDONLY|O_CLOEXEC);
            if(ns<0){result=-errno;break;}
            bool safe=cpuTargetNamespace(ns,request.inherited_namespace,companion,init);
            if(!safe){close(ns);result=-EPERM;break;}
            if(!cpuTaskAlive(pidfd)||!cpuTaskUid(task,request.target_uid)||cpuLoad(&state->ready)!=1){close(ns);result=-ECANCELED;break;}
            cpuStore(&state->phase,cpuSetns);
            if(setns(ns,CLONE_NEWNS)){result=-errno;close(ns);break;}close(ns);
            // A bind source must belong to the current mount namespace. Reopen the fixed path
            // here, then match the pinned inode; a companion-namespace FD can cause EINVAL.
            char source[64],bootSource[64];
            if(profile>=0){
                cpuStore(&state->phase,cpuProfile);
                int localProfile=open(profilePath,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);
                if(localProfile<0){result=-errno;break;}
                if(!cpuSameProfile(profile,localProfile)){result=-ESTALE;break;}
                if(!cpuFdPath(localProfile,source,sizeof(source))){result=-EINVAL;break;}
            }
            if(boot>=0){
                cpuStore(&state->phase,cpuBoot);
                int localBoot=open(bootPath,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);
                if(localBoot<0){result=-errno;break;}
                if(!cpuSameProfile(boot,localBoot)){result=-ESTALE;break;}
                if(!cpuFdPath(localBoot,bootSource,sizeof(bootSource))){result=-EINVAL;break;}
            }
            // This is only the worker's verified app namespace; the companion never calls mount/setns.
            // Only /proc (where both binds land) is made private, so the binds never propagate to a
            // peer, while the app keeps receiving storage mounts (SD card, USB) on the rest of its tree.
            cpuStore(&state->phase,cpuPropagation);
            if(mount(nullptr,"/proc",nullptr,MS_PRIVATE,nullptr)){result=-errno;break;}
            if(!cpuTaskAlive(pidfd)||cpuLoad(&state->ready)!=1){result=-ECANCELED;break;}
            cpuStore(&state->phase,cpuBind);
            result=0;
            if(profile>=0&&mount(source,"/proc/cpuinfo",nullptr,MS_BIND,nullptr)){result=-errno;break;}
            if(boot>=0){
                cpuStore(&state->phase,cpuBoot);
                if(mount(bootSource,"/proc/sys/kernel/random/boot_id",nullptr,MS_BIND,nullptr)){result=-errno;break;}
            }
            // Optional extras: one that fails keeps its real value and never undoes the CPU or boot ID.
            if(plan.count){
                const bool sysPrivate=mount(nullptr,"/sys",nullptr,MS_PRIVATE,nullptr)==0;int done=0;
                for(int i=0;i<plan.count;i++){
                    if(!sysPrivate&&memcmp(plan.item[i].target,"/sys/",5)==0)continue;
                    int file=open(plan.item[i].source,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);if(file<0)continue;
                    char from[64];if(cpuFdPath(file,from,sizeof(from))&&mount(from,plan.item[i].target,nullptr,MS_BIND,nullptr)==0)done++;
                    close(file);
                }
                cpuStore(&state->sysDone,done);
            }
            cpuStore(&state->phase,cpuDone);
            break;
        }
        pollfd wait{pidfd,POLLIN,0};poll(&wait,1,10);
    }
    // The mount keeps the inodes alive; no per-launch file is left behind.
    for(int i=0;i<plan.count;i++)if(plan.item[i].once)unlink(plan.item[i].source);
    if(bootPath)unlink(bootPath);
    cpuStore(&state->result,result);_exit(result==0?0:1);
}
// Root-only salt keeps stable boot IDs unpredictable from the package name.
inline bool cpuBootSalt(char out[65]){
    static const char dir[]="/data/adb/copg-next",file[]="/data/adb/copg-next/bootid.salt";
    mkdir(dir,0700);
    uint8_t salt[32];
    for(int attempt=0;;attempt++){
        if(attempt>=2)return false;
        int fd=open(file,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);
        if(fd>=0){ssize_t n=read(fd,salt,sizeof(salt));close(fd);if(n!=sizeof(salt))return false;break;}
        if(errno!=ENOENT)return false;
        if(getrandom(salt,sizeof(salt),0)!=sizeof(salt))return false;
        fd=open(file,O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0600);
        if(fd<0){if(errno==EEXIST)continue;return false;}
        const bool ok=write(fd,salt,sizeof(salt))==sizeof(salt)&&fsync(fd)==0;close(fd);
        if(!ok){unlink(file);return false;}
        break;
    }
    static const char hex[]="0123456789abcdef";
    for(int i=0;i<32;i++){out[2*i]=hex[salt[i]>>4];out[2*i+1]=hex[salt[i]&15];}out[64]=0;
    return true;
}
// Creates the per-launch source file (system_file, 0444) and returns it pinned for inode checks.
inline int cpuBootFile(const CpuNamespaceRequest& request,pid_t pid,char* path,size_t capacity){
    char uuid[37];
    if(request.boot_mode==bootFixed)memcpy(uuid,request.boot_id,37);
    else if(request.boot_mode==bootChurn){uint8_t b[16];if(getrandom(b,sizeof(b),0)!=sizeof(b))return -EIO;formatBootUuid(b,uuid);}
    else{char salt[65];if(!cpuBootSalt(salt))return -EIO;deriveBootUuid(salt,request.package,uuid);}
    if(snprintf(path,capacity,"/data/adb/modules/COPG/runtime/bootid-%d",pid)>=static_cast<int>(capacity))return -ENAMETOOLONG;
    unlink(path);
    int fd=open(path,O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0444);if(fd<0)return -errno;
    uuid[36]='\n';
    static const char context[]="u:object_r:system_file:s0";
    errno=0;
    const bool ok=write(fd,uuid,37)==37&&fsetxattr(fd,"security.selinux",context,sizeof(context),0)==0;
    if(!ok){const int err=errno?errno:EIO;close(fd);unlink(path);return -err;}
    return fd;
}
inline size_t sysRead(const char* path,char* out,size_t capacity){
    int fd=open(path,O_RDONLY|O_CLOEXEC);if(fd<0)return 0;
    size_t size=0;ssize_t n;while(size+1<capacity&&(n=read(fd,out+size,capacity-1-size))>0)size+=static_cast<size_t>(n);
    close(fd);out[size]=0;return size;
}
// Adds "<target> reads <value>" to the plan. Source files are shared, read-only and named after their value.
inline void sysAdd(SysPlan& plan,const char* value,const char* target){
    if(plan.count>=sysMaxItems||access(target,F_OK)!=0)return;
    static const char dir[]="/data/adb/modules/COPG/runtime/sysfs",context[]="u:object_r:system_file:s0";
    if(mkdir(dir,0755)==0)setxattr(dir,"security.selinux",context,sizeof(context),0);
    SysItem& item=plan.item[plan.count];item.once=false;
    if(snprintf(item.source,sizeof(item.source),"%s/%s",dir,value)>=static_cast<int>(sizeof(item.source))||
       snprintf(item.target,sizeof(item.target),"%s",target)>=static_cast<int>(sizeof(item.target)))return;
    char want[40],have[40];const int length=snprintf(want,sizeof(want),"%s\n",value);if(length<=1||length>=static_cast<int>(sizeof(want)))return;
    if(sysRead(item.source,have,sizeof(have))!=static_cast<size_t>(length)||memcmp(have,want,length)!=0){
        // Written aside and renamed, so an app starting at the same time never binds a half-written file.
        char temp[112];snprintf(temp,sizeof(temp),"%s.%d",item.source,static_cast<int>(gettid()));unlink(temp);
        int fd=open(temp,O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0444);if(fd<0)return;
        const bool ok=write(fd,want,length)==length&&fchmod(fd,0444)==0&&fsetxattr(fd,"security.selinux",context,sizeof(context),0)==0;
        close(fd);if(!ok||rename(temp,item.source)!=0){unlink(temp);return;}
    }
    plan.count++;
}
// Adds "<target> cannot be read" to the plan.
inline void sysDeny(SysPlan& plan,const char* target){
    if(plan.count>=sysMaxItems||access(target,F_OK)!=0)return;
    static const char dir[]="/data/adb/modules/COPG/runtime/sysfs",source[]="/data/adb/modules/COPG/runtime/sysfs/denied",context[]="u:object_r:system_file:s0";
    if(mkdir(dir,0755)==0)setxattr(dir,"security.selinux",context,sizeof(context),0);
    struct stat st{};
    if(lstat(source,&st)!=0||!S_ISREG(st.st_mode)||(st.st_mode&07777)!=0||st.st_size!=0){
        char temp[112];snprintf(temp,sizeof(temp),"%s.%d",source,static_cast<int>(gettid()));unlink(temp);
        int fd=open(temp,O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0);if(fd<0)return;
        const bool ok=fsetxattr(fd,"security.selinux",context,sizeof(context),0)==0;
        close(fd);if(!ok||rename(temp,source)!=0){unlink(temp);return;}
    }
    SysItem& item=plan.item[plan.count];item.once=false;
    snprintf(item.source,sizeof(item.source),"%s",source);
    if(snprintf(item.target,sizeof(item.target),"%s",target)>=static_cast<int>(sizeof(item.target)))return;
    plan.count++;
}
// The other lines are the phone's real ones at launch, so free memory is never overstated.
inline void memPlan(uint32_t gb,pid_t pid,SysPlan& plan){
    if(plan.count>=sysMaxItems)return;
    static const char context[]="u:object_r:system_file:s0";
    char real[8192],text[8192+64];const size_t length=memInfoWithTotal(std::string_view(real,sysRead("/proc/meminfo",real,sizeof(real))),ramTotalKb(gb),text,sizeof(text));
    if(!length)return;
    SysItem& item=plan.item[plan.count];
    snprintf(item.source,sizeof(item.source),"/data/adb/modules/COPG/runtime/meminfo-%d",static_cast<int>(pid));snprintf(item.target,sizeof(item.target),"/proc/meminfo");
    unlink(item.source);int fd=open(item.source,O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0444);if(fd<0)return;
    const bool ok=write(fd,text,length)==static_cast<ssize_t>(length)&&fsetxattr(fd,"security.selinux",context,sizeof(context),0)==0;close(fd);
    if(!ok){unlink(item.source);return;}
    item.once=true;plan.count++;
}
inline void sysPlan(const CpuNamespaceRequest& request,const char* profilePath,SysPlan& plan){
    char value[32],path[96];
    if(request.gpu[0])sysAdd(plan,request.gpu,"/sys/class/kgsl/kgsl-3d0/gpu_model");
    if(!(request.options&nsCpu))return;
    static thread_local char text[65536];uint32_t midr[sysMaxCpus];
    const int cores=sysMidrs(std::string_view(text,sysRead(profilePath,text,sizeof(text))),midr);
    for(int i=0;i<cores;i++){
        snprintf(value,sizeof(value),"0x%016x",midr[i]);
        snprintf(path,sizeof(path),"/sys/devices/system/cpu/cpu%d/regs/identification/midr_el1",i);sysAdd(plan,value,path);
    }
    const SysChip* chip=findSysChip(request.key);if(!chip)return;
    if(chip->soc_id){snprintf(value,sizeof(value),"%d",chip->soc_id);sysAdd(plan,value,"/sys/devices/soc0/soc_id");}
    for(int policy=0;policy<sysMaxCpus;policy++){
        char list[128];snprintf(path,sizeof(path),"/sys/devices/system/cpu/cpufreq/policy%d/related_cpus",policy);
        const int last=sysLastCpu(std::string_view(list,sysRead(path,list,sizeof(list))));if(last<0)continue;
        snprintf(value,sizeof(value),"%u",chip->khz[last<chip->cores?last:chip->cores-1]);
        for(const char* file:{"cpuinfo_max_freq","scaling_max_freq"}){
            snprintf(path,sizeof(path),"/sys/devices/system/cpu/cpufreq/policy%d/%s",policy,file);sysAdd(plan,value,path);
        }
        for(const char* file:sysDeniedFiles){
            snprintf(path,sizeof(path),"/sys/devices/system/cpu/cpufreq/policy%d/%s",policy,file);sysDeny(plan,path);
        }
    }
}
// Receiver enables credentials before announcing readiness: never trust SO_PEERCRED of a brokered socket.
inline int receiveCpuNamespace(int socket){
    int enabled=1;if(setsockopt(socket,SOL_SOCKET,SO_PASSCRED,&enabled,sizeof(enabled)))return -errno;
    const char ready='C';if(send(socket,&ready,1,MSG_NOSIGNAL)!=1)return -EIO;
    CpuNamespaceRequest request{};
    alignas(cmsghdr) char control[CMSG_SPACE(sizeof(int)*4)+CMSG_SPACE(sizeof(ucred))]{};
    iovec io{&request,sizeof(request)};msghdr msg{};msg.msg_iov=&io;msg.msg_iovlen=1;msg.msg_control=control;msg.msg_controllen=sizeof(control);
    const ssize_t received=recvmsg(socket,&msg,MSG_CMSG_CLOEXEC|MSG_WAITALL);
    int shared=-1,rights=0,credentials=0;ucred sender{};
    for(auto c=CMSG_FIRSTHDR(&msg);c;c=CMSG_NXTHDR(&msg,c)){
        if(c->cmsg_level!=SOL_SOCKET)continue;
        if(c->cmsg_type==SCM_RIGHTS&&c->cmsg_len>=CMSG_LEN(sizeof(int))){
            const size_t n=(c->cmsg_len-CMSG_LEN(0))/sizeof(int);
            for(size_t i=0;i<n;i++){int descriptor;memcpy(&descriptor,CMSG_DATA(c)+i*sizeof(int),sizeof(int));if(rights++==0)shared=descriptor;else close(descriptor);}
        }else if(c->cmsg_type==SCM_CREDENTIALS&&c->cmsg_len==CMSG_LEN(sizeof(ucred))){memcpy(&sender,CMSG_DATA(c),sizeof(sender));credentials++;}
    }
    int result=-EINVAL,task=-1,pidfd=-1,profile=-1,boot=-1;CpuSharedState* state=nullptr;char bootPath[96]{};const SysPlan* planned=nullptr;
    do{
        if(received!=sizeof(request)||(msg.msg_flags&(MSG_CTRUNC|MSG_TRUNC))||rights!=1||credentials!=1)break;
        if(!validCpuRequest(request,sender)){result=-EPERM;break;}
        struct stat file{},current{},init{};
        if(!cpuSharedFile(shared))break;
        void* mapped=mmap(nullptr,cpuStateSize,PROT_READ|PROT_WRITE,MAP_SHARED,shared,0);
        if(mapped==MAP_FAILED){result=-errno;break;}state=static_cast<CpuSharedState*>(mapped);
        if(cpuLoad(&state->ready)!=0||cpuLoad(&state->result)!=cpuPending)break;
        pidfd=cpuPidfd(sender.pid);if(pidfd<0){result=-errno;break;}
        char path[128];snprintf(path,sizeof(path),"/proc/%d",sender.pid);
        task=open(path,O_PATH|O_DIRECTORY|O_CLOEXEC|O_NOFOLLOW);
        if(task<0||!cpuTaskAlive(pidfd)){result=-ESRCH;break;}
        // The sender blocks on our reply, so it is still in the namespace it inherited from zygote.
        if(!request.inherited_namespace){
            struct stat own{};if(fstatat(task,"ns/mnt",&own,0)){result=-errno;break;}
            if(!own.st_ino||!cpuTaskAlive(pidfd)){result=-ESRCH;break;}
            request.inherited_namespace=own.st_ino;
        }
        if(stat("/proc/self/ns/mnt",&current)||stat("/proc/1/ns/mnt",&init)){result=-errno;break;}
        path[0]=0;
        if(request.options&nsCpu){
            snprintf(path,sizeof(path),"/data/adb/modules/COPG/CPU/cpuinfo_%s",request.key);
            profile=open(path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);if(profile<0){result=-errno;break;}
            if(fstat(profile,&file)||!S_ISREG(file.st_mode)||file.st_size<=0||file.st_size>262144)break;
        }
        static thread_local SysPlan plan;plan.count=0;
        if(request.options&nsSys)sysPlan(request,path,plan);
        if(request.options&nsMem)memPlan(request.ram_gb,sender.pid,plan);
        cpuStore(&state->sysTotal,plan.count);planned=&plan;
        rlimit limit{};if(getrlimit(RLIMIT_NOFILE,&limit)||limit.rlim_cur>1048576){result=-E2BIG;break;}
        if(request.options&nsBoot){boot=cpuBootFile(request,sender.pid,bootPath,sizeof(bootPath));if(boot<0){result=boot;boot=-1;bootPath[0]=0;break;}}
        pid_t child=cpuFork();
        if(child==0){
            pid_t worker=cpuFork();if(worker<0)_exit(1);if(worker>0)_exit(0);
            cpuNamespaceWorker(request,state,task,pidfd,profile,current.st_ino,init.st_ino,path,boot,boot>=0?bootPath:nullptr,static_cast<unsigned>(limit.rlim_cur),plan);
        }
        if(child<0){result=-errno;break;}
        int status=0;pid_t waited;do{waited=waitpid(child,&status,0);}while(waited<0&&errno==EINTR);
        // The detached worker owns (and unlinks) the boot ID file from here on.
        if(waited==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0){result=0;bootPath[0]=0;}else result=-ECHILD;
    }while(false);
    if(result!=0&&state)cpuStore(&state->result,result);
    if(result!=0&&planned)for(int i=0;i<planned->count;i++)if(planned->item[i].once)unlink(planned->item[i].source);
    if(state)munmap(state,cpuStateSize);
    if(profile>=0)close(profile);
    if(boot>=0)close(boot);
    if(bootPath[0])unlink(bootPath);
    if(task>=0)close(task);
    if(pidfd>=0)close(pidfd);
    if(shared>=0)close(shared);
    return result;
}
inline bool sendCpuNamespace(int socket,int shared,uint32_t options,std::string_view key,int bootMode,std::string_view bootId,std::string_view package,uint64_t inherited,uid_t uid,std::string_view gpu={},uint32_t ram=0){
    if((options&nsCpu)&&!validCpuKey(key))return false;
    if(key.size()>40||bootId.size()>36||package.size()>255||gpu.size()>23)return false;
    char ready=0;if(recv(socket,&ready,1,MSG_WAITALL)!=1||ready!='C')return false;
    CpuNamespaceRequest request{};request.protocol=cpuProtocol;request.options=options;request.target_uid=uid;request.target_pid=getpid();request.inherited_namespace=inherited;
    if(options&nsCpu)memcpy(request.key,key.data(),key.size());
    if(options&nsMem)request.ram_gb=ram;
    if(options&nsSys)memcpy(request.gpu,gpu.data(),gpu.size());
    if(options&nsBoot){request.boot_mode=static_cast<char>(bootMode);memcpy(request.boot_id,bootId.data(),bootId.size());memcpy(request.package,package.data(),package.size());}
    alignas(cmsghdr) char control[CMSG_SPACE(sizeof(int))+CMSG_SPACE(sizeof(ucred))]{};
    iovec io{&request,sizeof(request)};msghdr msg{};msg.msg_iov=&io;msg.msg_iovlen=1;msg.msg_control=control;msg.msg_controllen=sizeof(control);
    auto c=CMSG_FIRSTHDR(&msg);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_RIGHTS;c->cmsg_len=CMSG_LEN(sizeof(int));memcpy(CMSG_DATA(c),&shared,sizeof(shared));
    c=CMSG_NXTHDR(&msg,c);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_CREDENTIALS;c->cmsg_len=CMSG_LEN(sizeof(ucred));ucred sender{getpid(),getuid(),getgid()};memcpy(CMSG_DATA(c),&sender,sizeof(sender));
    return sendmsg(socket,&msg,MSG_NOSIGNAL)==sizeof(request);
}
// mmap survives Zygote FD sanitation; neither socket nor memfd is retained into the app.
inline CpuSharedState* prepareCpuNamespace(int socket,uint32_t options,std::string_view key,int bootMode,std::string_view bootId,std::string_view package,uint64_t inherited,uid_t uid,int& result,std::string_view gpu={},uint32_t ram=0){
    result=-EINVAL;int shared=cpuMemfd();if(shared<0){result=-errno;return nullptr;}
    CpuSharedState* state=nullptr;
    do{
        if(ftruncate(shared,cpuStateSize)){result=-errno;break;}
        void* mapped=mmap(nullptr,cpuStateSize,PROT_READ|PROT_WRITE,MAP_SHARED,shared,0);
        if(mapped==MAP_FAILED){result=-errno;break;}state=static_cast<CpuSharedState*>(mapped);
        cpuStore(&state->ready,0);cpuStore(&state->result,cpuPending);cpuStore(&state->phase,cpuPrepare);
        if(fcntl(shared,F_ADD_SEALS,F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL)){result=-errno;break;}
        if(!sendCpuNamespace(socket,shared,options,key,bootMode,bootId,package,inherited,uid,gpu,ram)){result=-EIO;break;}
        if(recv(socket,&result,sizeof(result),MSG_WAITALL)!=sizeof(result)){result=-EIO;break;}
        if(result==0){close(shared);return state;}
    }while(false);
    close(shared);if(state){cpuStore(&state->ready,-1);munmap(state,cpuStateSize);}return nullptr;
}
inline int finishCpuNamespace(CpuSharedState* state,int* phase=nullptr,int* sysDone=nullptr,int* sysTotal=nullptr){
    cpuStore(&state->ready,1);const int64_t start=cpuNowMs();int result=cpuPending;
    while(start>=0){
        result=cpuLoad(&state->result);if(result!=cpuPending)break;
        const int64_t now=cpuNowMs();if(now<start||now-start>=3000)break;
        timespec pause{0,1000000};nanosleep(&pause,nullptr);
    }
    if(result==cpuPending){cpuStore(&state->ready,-1);result=-ETIMEDOUT;}
    if(phase)*phase=cpuLoad(&state->phase);
    if(sysDone)*sysDone=cpuLoad(&state->sysDone);
    if(sysTotal)*sysTotal=cpuLoad(&state->sysTotal);
    munmap(state,cpuStateSize);return result;
}
}
