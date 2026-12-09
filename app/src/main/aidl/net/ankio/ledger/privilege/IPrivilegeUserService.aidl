package net.ankio.ledger.privilege;

import android.os.ParcelFileDescriptor;

interface IPrivilegeUserService {
    /** 结束服务进程 */
    void destroy();
    /** 以 shell 身份读取当前前台包名 */
    String foregroundPackage();
    /** 执行 screencap -p，返回 PNG 字节流读端；失败返回 null */
    ParcelFileDescriptor screencap();
}
