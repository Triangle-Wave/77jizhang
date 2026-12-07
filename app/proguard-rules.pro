# WebView invokes these methods by their JavaScript names. Keep only the annotated API,
# rather than disabling obfuscation for the entire application or UI package.
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Enum names form persisted SQLite/backup values and the WebView JSON protocol.
# Keep application enum constants while allowing implementation classes to shrink & rename.
-keepclassmembers enum net.ankio.ledger.** {
    public static **[] values();
    public static ** valueOf(java.lang.String);
    public static <fields>;
}

# Flatten obfuscated classes into a single short package to obscure module boundaries in jadx,
# and strip source filenames & line-number tables from distributed DEX bytecode.
-repackageclasses 'o'
-allowaccessmodification
-renamesourcefileattribute ""

# Strip Android framework debug/info/warning log calls from release bytecode.
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
}

# Native JNI security shield registered dynamically via JNI_OnLoad.
-keep class net.ankio.ledger.security.SecurityGuard {
    private static native <methods>;
}

# Optional V6 JNI entry points are looked up by native symbol/class names.
-keep class ai.onnxruntime.** { *; }
-keepclasseswithmembernames,includedescriptorclasses class * { native <methods>; }
