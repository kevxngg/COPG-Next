#include "cpu_namespace.hpp"
#include <cassert>
#include <cstdio>

// No privileges, global mounts, Android runtime or installed CPU profiles are needed.
static void requestValidation(){
    copg::CpuNamespaceRequest r{};r.protocol=copg::cpuProtocol;r.options=copg::nsCpu;r.target_pid=123;r.target_uid=10123;r.inherited_namespace=44;memcpy(r.key,"sd8elite",9);
    ucred sender{123,0,0};assert(copg::validCpuRequest(r,sender));
    sender.pid=124;assert(!copg::validCpuRequest(r,sender));sender.pid=123;
    sender.uid=10123;assert(!copg::validCpuRequest(r,sender));sender.uid=0;
    r.protocol++;assert(!copg::validCpuRequest(r,sender));r.protocol--;
    r.options=0;assert(!copg::validCpuRequest(r,sender));r.options=8;assert(!copg::validCpuRequest(r,sender));r.options=copg::nsCpu;
    r.boot_mode=copg::bootStable;assert(!copg::validCpuRequest(r,sender));r.boot_mode=0;
    r.target_uid=0;assert(!copg::validCpuRequest(r,sender));r.target_uid=10123;
    r.inherited_namespace=0;assert(copg::validCpuRequest(r,sender));r.inherited_namespace=44;   // resolved by the receiver
    memcpy(r.key,"../bad",7);assert(!copg::validCpuRequest(r,sender));
    memset(r.key,'a',sizeof(r.key));assert(!copg::validCpuRequest(r,sender));
    // Boot ID alone: no CPU key; each mode carries exactly the data it needs.
    memset(r.key,0,sizeof(r.key));r.options=copg::nsBoot;r.boot_mode=copg::bootChurn;assert(copg::validCpuRequest(r,sender));
    r.boot_mode=copg::bootStable;assert(!copg::validCpuRequest(r,sender));
    memcpy(r.package,"com.example.app",16);assert(copg::validCpuRequest(r,sender));
    memcpy(r.package,"../x",5);assert(!copg::validCpuRequest(r,sender));memset(r.package,0,sizeof(r.package));
    r.boot_mode=copg::bootFixed;assert(!copg::validCpuRequest(r,sender));
    memcpy(r.boot_id,"0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9",37);assert(copg::validCpuRequest(r,sender));
    r.boot_mode=copg::bootChurn;assert(!copg::validCpuRequest(r,sender));r.boot_mode=copg::bootFixed;
    memcpy(r.boot_id,"0F1E2D3C-4b5a-4978-8695-a4b3c2d1e0f9",37);assert(!copg::validCpuRequest(r,sender));
    memset(r.boot_id,'a',sizeof(r.boot_id));assert(!copg::validCpuRequest(r,sender));memset(r.boot_id,0,sizeof(r.boot_id));
    r.boot_mode=4;assert(!copg::validCpuRequest(r,sender));
    r.options=copg::nsCpu|copg::nsBoot;r.boot_mode=copg::bootChurn;memcpy(r.key,"sd8elite",9);assert(copg::validCpuRequest(r,sender));
    r.options=copg::nsCpu;r.boot_mode=0;
    assert(copg::validBootUuid("0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9"));assert(!copg::validBootUuid("0f1e2d3c4b5a-4978-8695-a4b3c2d1e0f9a"));
    uint8_t bytes[16];for(int i=0;i<16;i++)bytes[i]=static_cast<uint8_t>(0xff-i);char uuid[37];copg::formatBootUuid(bytes,uuid);
    assert(copg::validBootUuid(uuid)&&uuid[14]=='4'&&(uuid[19]=='8'||uuid[19]=='9'||uuid[19]=='a'||uuid[19]=='b'));
    char a[37],b[37],c[37];copg::deriveBootUuid("salt","com.example.app",a);copg::deriveBootUuid("salt","com.example.app",b);copg::deriveBootUuid("salt","com.example.other",c);
    assert(strcmp(a,b)==0&&strcmp(a,c)!=0&&copg::validBootUuid(a));copg::deriveBootUuid("other","com.example.app",c);assert(strcmp(a,c)!=0);
    assert(copg::cpuPrivateNamespace(5,1,2,3));
    assert(!copg::cpuPrivateNamespace(1,1,2,3));assert(!copg::cpuPrivateNamespace(2,1,2,3));
    assert(!copg::cpuPrivateNamespace(3,1,2,3));assert(!copg::cpuPrivateNamespace(5,0,2,3));
    const char good[]="Name:\ttest\nUid:\t10123\t10123\t10123\t10123\nGid:\t1\n";
    assert(copg::cpuStatusUid(good,sizeof(good)-1,10123));assert(!copg::cpuStatusUid(good,sizeof(good)-1,10124));
    const char bad[]="Uid:\t10123\t0\t10123\t10123\n";assert(!copg::cpuStatusUid(bad,sizeof(bad)-1,10123));
    const char overflow[]="Uid:\t4294977419\t10123\t10123\t10123\n";assert(!copg::cpuStatusUid(overflow,sizeof(overflow)-1,10123));
    const char shortUid[]="Uid:\t10123\t10123\t10123";assert(!copg::cpuStatusUid(shortUid,sizeof(shortUid)-1,10123));
}
static void profileValidation(){
    int pinned=copg::cpuMemfd(),other=copg::cpuMemfd();assert(pinned>=0&&other>=0);
    assert(ftruncate(pinned,32)==0&&ftruncate(other,32)==0);
    int same=dup(pinned);assert(same>=0);assert(copg::cpuSameProfile(pinned,same));
    assert(!copg::cpuSameProfile(pinned,other));
    int ordinary=open("/dev/null",O_RDONLY|O_CLOEXEC);assert(ordinary>=0);assert(!copg::cpuSameProfile(pinned,ordinary));close(ordinary);
    assert(ftruncate(pinned,0)==0);assert(!copg::cpuSameProfile(pinned,same));
    assert(ftruncate(pinned,262145)==0);assert(!copg::cpuSameProfile(pinned,same));
    assert(ftruncate(pinned,262144)==0);assert(copg::cpuSameProfile(pinned,same));
    char path[64];assert(copg::cpuFdPath(0,path,sizeof(path))&&strcmp(path,"/proc/self/fd/0")==0);
    assert(copg::cpuFdPath(2147483647,path,sizeof(path))&&strcmp(path,"/proc/self/fd/2147483647")==0);
    assert(!copg::cpuFdPath(-1,path,sizeof(path)));assert(!copg::cpuFdPath(10,path,16));
    assert(copg::cpuFdPath(same,path,sizeof(path)));int reopened=open(path,O_RDONLY|O_CLOEXEC);assert(reopened>=0);
    assert(copg::cpuSameProfile(pinned,reopened));close(reopened);close(same);close(pinned);close(other);
}
static void descriptorValidation(){
    int ordinary=open("/dev/null",O_RDONLY|O_CLOEXEC);assert(ordinary>=0);
    assert(!copg::cpuSharedFile(ordinary));assert(!copg::cpuTargetNamespace(ordinary,1,2,3));close(ordinary);
    int ns=open("/proc/self/ns/mnt",O_RDONLY|O_CLOEXEC);assert(ns>=0);struct stat st{};assert(fstat(ns,&st)==0);
    assert(!copg::cpuTargetNamespace(ns,st.st_ino,1,2));assert(!copg::cpuTargetNamespace(ns,1,st.st_ino,2));
    assert(!copg::cpuTargetNamespace(ns,1,2,st.st_ino));close(ns);
    int fd=copg::cpuMemfd();assert(fd>=0);assert(ftruncate(fd,copg::cpuStateSize)==0);assert(!copg::cpuSharedFile(fd));
    void* mapping=mmap(nullptr,copg::cpuStateSize,PROT_READ|PROT_WRITE,MAP_SHARED,fd,0);assert(mapping!=MAP_FAILED);
    assert(fcntl(fd,F_ADD_SEALS,F_SEAL_GROW|F_SEAL_SHRINK|F_SEAL_SEAL)==0);assert(copg::cpuSharedFile(fd));
    assert(ftruncate(fd,0)==-1);close(fd);
    // Shared mapping and synchronization survive closing every transferred state descriptor.
    auto state=static_cast<copg::CpuSharedState*>(mapping);copg::cpuStore(&state->ready,0);copg::cpuStore(&state->result,copg::cpuPending);copg::cpuStore(&state->phase,copg::cpuPrepare);
    pid_t child=fork();assert(child>=0);
    if(child==0){while(copg::cpuLoad(&state->ready)!=1){timespec t{0,1000000};nanosleep(&t,nullptr);}copg::cpuStore(&state->phase,copg::cpuDone);copg::cpuStore(&state->result,0);_exit(0);}
    int phase=-1;assert(copg::finishCpuNamespace(state,&phase)==0);assert(phase==copg::cpuDone);assert(strcmp(copg::cpuPhaseName(phase),"done")==0);int status=0;assert(waitpid(child,&status,0)==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0);
    int pidfd=copg::cpuPidfd(getpid());assert(pidfd>=0);assert(copg::cpuTaskAlive(pidfd));close(pidfd);
}
static void authenticatedTransportRejectsOrdinaryFd(){
    int sockets[2];assert(socketpair(AF_UNIX,SOCK_STREAM|SOCK_CLOEXEC,0,sockets)==0);
    pid_t child=fork();assert(child>=0);
    if(child==0){
        close(sockets[0]);timeval t{2,0};setsockopt(sockets[1],SOL_SOCKET,SO_RCVTIMEO,&t,sizeof(t));
        int result=copg::receiveCpuNamespace(sockets[1]);assert(send(sockets[1],&result,sizeof(result),MSG_NOSIGNAL)==sizeof(result));
        close(sockets[1]);_exit(0);
    }
    close(sockets[1]);int fd=open("/dev/null",O_RDONLY|O_CLOEXEC);assert(fd>=0);
    assert(copg::sendCpuNamespace(sockets[0],fd,copg::nsCpu,"sd8elite",0,"","",1,10123));close(fd);
    int result=0;assert(recv(sockets[0],&result,sizeof(result),MSG_WAITALL)==sizeof(result));
    // Root reaches descriptor validation; other UIDs are rejected at authentication.
    assert(result==(getuid()==0?-EINVAL:-EPERM));close(sockets[0]);
    int status=0;assert(waitpid(child,&status,0)==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0);
}
static void malformedTransport(){
    for(int test=0;test<4;test++){
        int sockets[2];assert(socketpair(AF_UNIX,SOCK_STREAM|SOCK_CLOEXEC,0,sockets)==0);
        pid_t child=fork();assert(child>=0);
        if(child==0){close(sockets[0]);timeval t{2,0};setsockopt(sockets[1],SOL_SOCKET,SO_RCVTIMEO,&t,sizeof(t));int result=copg::receiveCpuNamespace(sockets[1]);close(sockets[1]);_exit(result<0?0:1);}
        close(sockets[1]);char ready=0;assert(recv(sockets[0],&ready,1,MSG_WAITALL)==1&&ready=='C');
        copg::CpuNamespaceRequest r{};r.protocol=copg::cpuProtocol;r.options=copg::nsCpu;r.target_pid=getpid()+1;r.target_uid=10123;r.inherited_namespace=1;memcpy(r.key,"sd8elite",9);
        int fd=open("/dev/null",O_RDONLY|O_CLOEXEC);assert(fd>=0);
        alignas(cmsghdr) char control[CMSG_SPACE(2*sizeof(int))]{};
        iovec io{&r,test==2?sizeof(r)-1:sizeof(r)};msghdr msg{};msg.msg_iov=&io;msg.msg_iovlen=1;
        if(test!=0){msg.msg_control=control;msg.msg_controllen=CMSG_SPACE((test==1?2:1)*sizeof(int));auto c=CMSG_FIRSTHDR(&msg);c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_RIGHTS;c->cmsg_len=CMSG_LEN((test==1?2:1)*sizeof(int));int descriptors[]{fd,fd};memcpy(CMSG_DATA(c),descriptors,(test==1?2:1)*sizeof(int));}
        assert(sendmsg(sockets[0],&msg,MSG_NOSIGNAL)==static_cast<ssize_t>(io.iov_len));close(fd);shutdown(sockets[0],SHUT_WR);close(sockets[0]);
        int status=0;assert(waitpid(child,&status,0)==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0);
    }
}
static void sysPlanning(){
    copg::CpuNamespaceRequest r{};r.protocol=copg::cpuProtocol;r.target_pid=123;r.target_uid=10123;r.inherited_namespace=44;ucred sender{123,0,0};
    r.options=copg::nsSys;assert(!copg::validCpuRequest(r,sender));                      // nothing to show
    memcpy(r.gpu,"Adreno750v2",12);assert(copg::validCpuRequest(r,sender));
    r.options=copg::nsBoot;r.boot_mode=copg::bootChurn;assert(!copg::validCpuRequest(r,sender));r.boot_mode=0;
    r.options=copg::nsSys;memcpy(r.gpu,"../x",5);assert(!copg::validCpuRequest(r,sender));
    memset(r.gpu,'a',sizeof(r.gpu));assert(!copg::validCpuRequest(r,sender));memset(r.gpu,0,sizeof(r.gpu));
    r.options=copg::nsSys|copg::nsCpu;memcpy(r.key,"sd8elite",9);assert(copg::validCpuRequest(r,sender));
    uint32_t midr[copg::sysMaxCpus];
    const char text[]="Processor\t: AArch64 Processor rev 4 (aarch64)\nprocessor\t: 0\nBogoMIPS\t: 38.40\nCPU implementer\t: 0x51\nCPU architecture: 8\nCPU variant\t: 0x4\nCPU part\t: 0x001\nCPU revision\t: 4\n\n"
        "processor : 1\nCPU implementer : 0x41\nCPU variant : 0x0\nCPU part : 0xd82\nCPU revision : 1\n\nHardware : x\n";
    assert(copg::sysMidrs(text,midr)==2&&midr[0]==0x514f0014&&midr[1]==0x410fd821);
    assert(copg::sysMidrs("",midr)==0);
    assert(copg::sysLastCpu("4 5 6 7\n")==7&&copg::sysLastCpu("0")==0&&copg::sysLastCpu("")==-1&&copg::sysLastCpu("10 11")==11);
    char mem[128];const char real[]="MemTotal:        7785892 kB\nMemFree:          123456 kB\n";
    size_t n=copg::memInfoWithTotal(real,copg::ramTotalKb(16),mem,sizeof(mem));assert(std::string_view(mem,n)=="MemTotal:       15770583 kB\nMemFree:          123456 kB\n");
    n=copg::memInfoWithTotal(real,copg::ramTotalKb(4),mem,sizeof(mem));assert(std::string_view(mem,n)=="MemTotal:        3942645 kB\nMemFree:          123456 kB\n");
    assert(!copg::memInfoWithTotal("MemFree: 1 kB\n",1,mem,sizeof(mem))&&!copg::memInfoWithTotal(real,1,mem,20));
    r.options=copg::nsMem;memset(r.key,0,sizeof(r.key));assert(!copg::validCpuRequest(r,sender));r.ram_gb=16;assert(copg::validCpuRequest(r,sender));r.ram_gb=33;assert(!copg::validCpuRequest(r,sender));
    r.options=copg::nsCpu;memcpy(r.key,"sd8elite",9);r.ram_gb=16;assert(!copg::validCpuRequest(r,sender));
    // Every bind of a phone with one policy per core still fits in the plan.
    static_assert(copg::sysMaxCpus*(1+2+sizeof(copg::sysDeniedFiles)/sizeof(copg::sysDeniedFiles[0]))+2<=copg::sysMaxItems);
    assert(copg::findSysChip("sd8elite")->soc_id==618&&!copg::findSysChip("nope"));
    for(const auto& chip:copg::sysChips)for(int i=0;i<chip.cores;i++)assert(chip.khz[i]>1000000&&chip.khz[i]<6000000);
}
int main(){sysPlanning();requestValidation();profileValidation();descriptorValidation();authenticatedTransportRejectsOrdinaryFd();malformedTransport();puts("CPU protocol, credentials, namespace, sealed mapping, and transport rejection tests passed");return 0;}
