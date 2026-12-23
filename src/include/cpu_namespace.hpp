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
constexpr uint32_t cpuProtocol=0x43505533;
// One private-namespace request can carry a CPU profile, a boot ID, or both.
constexpr uint32_t nsCpu=1,nsBoot=2;
enum BootMode {bootNone=0,bootStable=1,bootChurn=2,bootFixed=3};
enum CpuPhase {cpuPrepare=0,cpuWait=1,cpuNamespace=2,cpuSetns=3,cpuPropagation=4,cpuBind=5,cpuDone=6,cpuProfile=7,cpuBoot=8};
struct CpuSharedState {int ready;int result;int phase;};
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
inline bool validCpuRequest(const CpuNamespaceRequest& request,const ucred& sender){
    const bool cpu=request.options&nsCpu,boot=request.options&nsBoot;
    // inherited_namespace 0: the app could not stat its own namespace (e.g. a mount-hiding module
    // denies it); the receiver then reads it from the verified sender's /proc entry instead.
    if(request.protocol!=cpuProtocol||(request.options&~(nsCpu|nsBoot))||!(cpu||boot)||
       request.target_pid<=1||request.target_pid!=sender.pid||sender.uid!=0||
       request.target_uid<10000||request.target_uid>0x7fffffff)return false;
    if(!memchr(request.key,0,sizeof(request.key))||!memchr(request.boot_id,0,sizeof(request.boot_id))||!memchr(request.package,0,sizeof(request.package)))return false;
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
                               const char* profilePath,int boot,const char* bootPath,unsigned fdLimit){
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
            cpuStore(&state->phase,cpuDone);
            break;
        }
        pollfd wait{pidfd,POLLIN,0};poll(&wait,1,10);
    }
    // The mount keeps the boot ID inode alive; no per-launch file is left behind.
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
    int result=-EINVAL,task=-1,pidfd=-1,profile=-1,boot=-1;CpuSharedState* state=nullptr;char bootPath[96]{};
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
        rlimit limit{};if(getrlimit(RLIMIT_NOFILE,&limit)||limit.rlim_cur>1048576){result=-E2BIG;break;}
        if(request.options&nsBoot){boot=cpuBootFile(request,sender.pid,bootPath,sizeof(bootPath));if(boot<0){result=boot;boot=-1;bootPath[0]=0;break;}}
        pid_t child=cpuFork();
        if(child==0){
            pid_t worker=cpuFork();if(worker<0)_exit(1);if(worker>0)_exit(0);
            cpuNamespaceWorker(request,state,task,pidfd,profile,current.st_ino,init.st_ino,path,boot,boot>=0?bootPath:nullptr,static_cast<unsigned>(limit.rlim_cur));
        }
        if(child<0){result=-errno;break;}
        int status=0;pid_t waited;do{waited=waitpid(child,&status,0);}while(waited<0&&errno==EINTR);
        // The detached worker owns (and unlinks) the boot ID file from here on.
        if(waited==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0){result=0;bootPath[0]=0;}else result=-ECHILD;
    }while(false);
    if(result!=0&&state)cpuStore(&state->result,result);
    if(state)munmap(state,cpuStateSize);
    if(profile>=0)close(profile);
    if(boot>=0)close(boot);
    if(bootPath[0])unlink(bootPath);
    if(task>=0)close(task);
    if(pidfd>=0)close(pidfd);
    if(shared>=0)close(shared);
    return result;
}
inline bool sendCpuNamespace(int socket,int shared,uint32_t options,std::string_view key,int bootMode,std::string_view bootId,std::string_view package,uint64_t inherited,uid_t uid){
    if((options&nsCpu)&&!validCpuKey(key))return false;
    if(key.size()>40||bootId.size()>36||package.size()>255)return false;
    char ready=0;if(recv(socket,&ready,1,MSG_WAITALL)!=1||ready!='C')return false;
    CpuNamespaceRequest request{};request.protocol=cpuProtocol;request.options=options;request.target_uid=uid;request.target_pid=getpid();request.inherited_namespace=inherited;
    if(options&nsCpu)memcpy(request.key,key.data(),key.size());
    if(options&nsBoot){request.boot_mode=static_cast<char>(bootMode);memcpy(request.boot_id,bootId.data(),bootId.size());memcpy(request.package,package.data(),package.size());}
    alignas(cmsghdr) char control[CMSG_SPACE(sizeof(int))+CMSG_SPACE(sizeof(ucred))]{};
    iovec io{&request,sizeof(request)};msghdr msg{};msg.msg_iov=&io;msg.msg_iovlen=1;msg.msg_control=control;msg.msg_controllen=sizeof(control);
    auto c=CMSG_FIRSTHDR(&msg);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_RIGHTS;c->cmsg_len=CMSG_LEN(sizeof(int));memcpy(CMSG_DATA(c),&shared,sizeof(shared));
    c=CMSG_NXTHDR(&msg,c);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_CREDENTIALS;c->cmsg_len=CMSG_LEN(sizeof(ucred));ucred sender{getpid(),getuid(),getgid()};memcpy(CMSG_DATA(c),&sender,sizeof(sender));
    return sendmsg(socket,&msg,MSG_NOSIGNAL)==sizeof(request);
}
// mmap survives Zygote FD sanitation; neither socket nor memfd is retained into the app.
inline CpuSharedState* prepareCpuNamespace(int socket,uint32_t options,std::string_view key,int bootMode,std::string_view bootId,std::string_view package,uint64_t inherited,uid_t uid,int& result){
    result=-EINVAL;int shared=cpuMemfd();if(shared<0){result=-errno;return nullptr;}
    CpuSharedState* state=nullptr;
    do{
        if(ftruncate(shared,cpuStateSize)){result=-errno;break;}
        void* mapped=mmap(nullptr,cpuStateSize,PROT_READ|PROT_WRITE,MAP_SHARED,shared,0);
        if(mapped==MAP_FAILED){result=-errno;break;}state=static_cast<CpuSharedState*>(mapped);
        cpuStore(&state->ready,0);cpuStore(&state->result,cpuPending);cpuStore(&state->phase,cpuPrepare);
        if(fcntl(shared,F_ADD_SEALS,F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL)){result=-errno;break;}
        if(!sendCpuNamespace(socket,shared,options,key,bootMode,bootId,package,inherited,uid)){result=-EIO;break;}
        if(recv(socket,&result,sizeof(result),MSG_WAITALL)!=sizeof(result)){result=-EIO;break;}
        if(result==0){close(shared);return state;}
    }while(false);
    close(shared);if(state){cpuStore(&state->ready,-1);munmap(state,cpuStateSize);}return nullptr;
}
inline int finishCpuNamespace(CpuSharedState* state,int* phase=nullptr){
    cpuStore(&state->ready,1);const int64_t start=cpuNowMs();int result=cpuPending;
    while(start>=0){
        result=cpuLoad(&state->result);if(result!=cpuPending)break;
        const int64_t now=cpuNowMs();if(now<start||now-start>=3000)break;
        timespec pause{0,1000000};nanosleep(&pause,nullptr);
    }
    if(result==cpuPending){cpuStore(&state->ready,-1);result=-ETIMEDOUT;}
    if(phase)*phase=cpuLoad(&state->phase);
    munmap(state,cpuStateSize);return result;
}
}
