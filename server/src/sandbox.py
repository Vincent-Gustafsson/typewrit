# Runs a LaTeX compile confined with Landlock: it may read and write only its own folder,
# read and run the system and TeX Live, and nothing else (no /proc, no other projects, no network).
# Exit 125 if the kernel can't confine it: the compile must not run unconfined.
# sandbox.py <work dir> <read-only dirs, colon-separated> <writable files, colon-separated> <as bytes> <fsize bytes> <command> [args...]
import ctypes, os, resource, sys

libc = ctypes.CDLL(None, use_errno=True)
libc.syscall.restype = ctypes.c_long
CREATE, ADD_RULE, RESTRICT = 444, 445, 446

(EXECUTE, WRITE_FILE, READ_FILE, READ_DIR, REMOVE_DIR, REMOVE_FILE, MAKE_CHAR, MAKE_DIR,
 MAKE_REG, MAKE_SOCK, MAKE_FIFO, MAKE_BLOCK, MAKE_SYM, REFER, TRUNCATE, IOCTL_DEV) = (1 << i for i in range(16))


class RulesetAttr(ctypes.Structure):
    _fields_ = [("fs", ctypes.c_uint64), ("net", ctypes.c_uint64), ("scoped", ctypes.c_uint64)]


class PathBeneath(ctypes.Structure):
    _layout_ = "ms"
    _pack_ = 1
    _fields_ = [("allowed", ctypes.c_uint64), ("fd", ctypes.c_int32)]


def fail(msg):
    sys.stderr.write(f"sandbox: {msg}\n")
    sys.exit(125)


def main():
    work, readonly, writable, as_bytes, fsize, cmd = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), sys.argv[6:]
    abi = libc.syscall(CREATE, None, 0, 1)
    if abi < 1:
        fail(f"landlock unavailable (errno {ctypes.get_errno()})")

    handled = (1 << 13) - 1
    if abi >= 2: handled |= REFER
    if abi >= 3: handled |= TRUNCATE
    if abi >= 5: handled |= IOCTL_DEV
    attr = RulesetAttr(handled, 3 if abi >= 4 else 0, 3 if abi >= 6 else 0)
    size = 24 if abi >= 6 else 16 if abi >= 4 else 8
    rs = libc.syscall(CREATE, ctypes.byref(attr), size, 0)
    if rs < 0:
        fail(f"create ruleset (errno {ctypes.get_errno()})")

    def allow(path, rights):
        try:
            fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
        except FileNotFoundError:
            return
        if not os.path.isdir(path):
            rights &= EXECUTE | WRITE_FILE | READ_FILE | TRUNCATE | IOCTL_DEV
        rule = PathBeneath(rights & handled, fd)
        if libc.syscall(ADD_RULE, rs, 1, ctypes.byref(rule), 0) < 0:
            fail(f"rule for {path} (errno {ctypes.get_errno()})")
        os.close(fd)

    for p in ["/usr", "/bin", "/lib", "/lib64", "/sbin", "/etc"] + [p for p in readonly.split(":") if p]:
        allow(p, READ_FILE | READ_DIR | EXECUTE)
    allow("/dev/null", READ_FILE | WRITE_FILE | TRUNCATE | IOCTL_DEV)
    for p in [p for p in writable.split(":") if p]:
        allow(p, READ_FILE | WRITE_FILE | TRUNCATE)
    # No EXECUTE and no MAKE_SYM: nothing uploaded can be run, and no link can point out of the folder
    allow(work, READ_FILE | READ_DIR | WRITE_FILE | REMOVE_DIR | REMOVE_FILE | MAKE_DIR | MAKE_REG | REFER | TRUNCATE)

    resource.setrlimit(resource.RLIMIT_AS, (as_bytes, as_bytes))
    resource.setrlimit(resource.RLIMIT_FSIZE, (fsize, fsize))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        fail("no_new_privs")
    if libc.syscall(RESTRICT, rs, 0) != 0:
        fail(f"restrict (errno {ctypes.get_errno()})")
    os.close(rs)
    os.chdir(work)
    os.execvp(cmd[0], cmd)


main()
