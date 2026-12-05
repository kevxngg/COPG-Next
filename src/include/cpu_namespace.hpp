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
constexpr uint32_t cpuProtocol=0x43505532;
enum CpuPhase {cpuPrepare=0,cpuWait=1,cpuNamespace=2,cpuSetns=3,cpuPropagation=4,cpuBind=5,cpuDone=6,cpuProfile=7};
struct CpuSharedState {int ready;int result;int phase;};
inline const char* cpuPhaseName(int phase){
    switch(phase){
        case cpuPrepare:return "prepare";case cpuWait:return "wait";case cpuNamespace:return "ns";
        case cpuSetns:return "setns";case cpuPropagation:return "propagation";case cpuBind:return "bind";
        case cpuDone:return "done";case cpuProfile:return "profile";default:return "unknown";
    }
}
static_assert(__atomic_always_lock_free(sizeof(int),nullptr),"CPU state must be lock-free");
struct CpuNamespaceRequest {
    uint32_t protocol;
    uint32_t target_uid;
    int32_t target_pid;
    uint32_t reserved;
    uint64_t inherited_namespace;
    char key[41];
};
inline int cpuLoad(const int* value){return __atomic_load_n(value,__ATOMIC_ACQUIRE);}
inline void cpuStore(int* value,int next){__atomic_store_n(value,next,__ATOMIC_RELEASE);}
inline int64_t cpuNowMs(){timespec now{};if(clock_gettime(CLOCK_MONOTONIC,&now))return -1;return int64_t(now.tv_sec)*1000+now.tv_nsec/1000000;}
inline bool cpuPrivateNamespace(uint64_t target,uint64_t inherited,uint64_t companion,uint64_t init){
    return target&&inherited&&companion&&init&&target!=inherited&&target!=companion&&target!=init;
}
inline bool validCpuRequest(const CpuNamespaceRequest& request,const ucred& sender){
    return request.protocol==cpuProtocol&&!request.reserved&&request.inherited_namespace&&
        request.target_pid>1&&request.target_pid==sender.pid&&sender.uid==0&&
        request.target_uid>=10000&&request.target_uid<=0x7fffffff&&
        memchr(request.key,0,sizeof(request.key))&&validCpuKey(request.key);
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
inline void cpuCloseOthers(int keepA,int keepB,int keepC,unsigned limit){
    int keep[3]{keepA,keepB,keepC};
    for(int i=0;i<3;i++)for(int j=i+1;j<3;j++)if(keep[j]<keep[i]){int t=keep[i];keep[i]=keep[j];keep[j]=t;}
    unsigned start=0;
    for(int i=0;i<=3;i++){
        unsigned end=i==3?limit:static_cast<unsigned>(keep[i]);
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
                               const char* profilePath,unsigned fdLimit){
    cpuCloseOthers(task,pidfd,profile,fdLimit);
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
            cpuStore(&state->phase,cpuProfile);
            int localProfile=open(profilePath,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);
            if(localProfile<0){result=-errno;break;}
            if(!cpuSameProfile(profile,localProfile)){result=-ESTALE;break;}
            char source[64];if(!cpuFdPath(localProfile,source,sizeof(source))){result=-EINVAL;break;}
            // This is only the worker's verified app namespace; the companion never calls mount/setns.
            cpuStore(&state->phase,cpuPropagation);
            if(mount(nullptr,"/",nullptr,MS_REC|MS_PRIVATE,nullptr)){result=-errno;break;}
            if(!cpuTaskAlive(pidfd)||cpuLoad(&state->ready)!=1){result=-ECANCELED;break;}
            cpuStore(&state->phase,cpuBind);
            result=mount(source,"/proc/cpuinfo",nullptr,MS_BIND,nullptr)==0?0:-errno;
            if(result==0)cpuStore(&state->phase,cpuDone);
            break;
        }
        pollfd wait{pidfd,POLLIN,0};poll(&wait,1,10);
    }
    cpuStore(&state->result,result);_exit(result==0?0:1);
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
    int result=-EINVAL,task=-1,pidfd=-1,profile=-1;CpuSharedState* state=nullptr;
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
        if(stat("/proc/self/ns/mnt",&current)||stat("/proc/1/ns/mnt",&init)){result=-errno;break;}
        snprintf(path,sizeof(path),"/data/adb/modules/COPG/CPU/cpuinfo_%s",request.key);
        profile=open(path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);if(profile<0){result=-errno;break;}
        if(fstat(profile,&file)||!S_ISREG(file.st_mode)||file.st_size<=0||file.st_size>262144)break;
        rlimit limit{};if(getrlimit(RLIMIT_NOFILE,&limit)||limit.rlim_cur>1048576){result=-E2BIG;break;}
        pid_t child=cpuFork();
        if(child==0){
            pid_t worker=cpuFork();if(worker<0)_exit(1);if(worker>0)_exit(0);
            cpuNamespaceWorker(request,state,task,pidfd,profile,current.st_ino,init.st_ino,path,static_cast<unsigned>(limit.rlim_cur));
        }
        if(child<0){result=-errno;break;}
        int status=0;pid_t waited;do{waited=waitpid(child,&status,0);}while(waited<0&&errno==EINTR);
        if(waited==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0)result=0;else result=-ECHILD;
    }while(false);
    if(result!=0&&state)cpuStore(&state->result,result);
    if(state)munmap(state,cpuStateSize);
    if(profile>=0)close(profile);
    if(task>=0)close(task);
    if(pidfd>=0)close(pidfd);
    if(shared>=0)close(shared);
    return result;
}
inline bool sendCpuNamespace(int socket,int shared,std::string_view key,uint64_t inherited,uid_t uid){
    if(!validCpuKey(key))return false;
    char ready=0;if(recv(socket,&ready,1,MSG_WAITALL)!=1||ready!='C')return false;
    CpuNamespaceRequest request{};request.protocol=cpuProtocol;request.target_uid=uid;request.target_pid=getpid();request.inherited_namespace=inherited;memcpy(request.key,key.data(),key.size());
    alignas(cmsghdr) char control[CMSG_SPACE(sizeof(int))+CMSG_SPACE(sizeof(ucred))]{};
    iovec io{&request,sizeof(request)};msghdr msg{};msg.msg_iov=&io;msg.msg_iovlen=1;msg.msg_control=control;msg.msg_controllen=sizeof(control);
    auto c=CMSG_FIRSTHDR(&msg);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_RIGHTS;c->cmsg_len=CMSG_LEN(sizeof(int));memcpy(CMSG_DATA(c),&shared,sizeof(shared));
    c=CMSG_NXTHDR(&msg,c);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_CREDENTIALS;c->cmsg_len=CMSG_LEN(sizeof(ucred));ucred sender{getpid(),getuid(),getgid()};memcpy(CMSG_DATA(c),&sender,sizeof(sender));
    return sendmsg(socket,&msg,MSG_NOSIGNAL)==sizeof(request);
}
// mmap survives Zygote FD sanitation; neither socket nor memfd is retained into the app.
inline CpuSharedState* prepareCpuNamespace(int socket,std::string_view key,uint64_t inherited,uid_t uid,int& result){
    result=-EINVAL;int shared=cpuMemfd();if(shared<0){result=-errno;return nullptr;}
    CpuSharedState* state=nullptr;
    do{
        if(ftruncate(shared,cpuStateSize)){result=-errno;break;}
        void* mapped=mmap(nullptr,cpuStateSize,PROT_READ|PROT_WRITE,MAP_SHARED,shared,0);
        if(mapped==MAP_FAILED){result=-errno;break;}state=static_cast<CpuSharedState*>(mapped);
        cpuStore(&state->ready,0);cpuStore(&state->result,cpuPending);cpuStore(&state->phase,cpuPrepare);
        if(fcntl(shared,F_ADD_SEALS,F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL)){result=-errno;break;}
        if(!sendCpuNamespace(socket,shared,key,inherited,uid)){result=-EIO;break;}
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
