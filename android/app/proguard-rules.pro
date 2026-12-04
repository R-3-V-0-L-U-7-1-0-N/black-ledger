# Black Ledger — Production R8 / ProGuard Rules (Capacitor + Plugins + AndroidX)

# Preserve Capacitor core bridge, annotations, and JavaScript interfaces
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

# Preserve WebView JavaScript interfaces
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve MainActivity & AndroidX FileProvider (required for .blsave.json Share Sheet)
-keep class com.revolution.blackledger.MainActivity { *; }
-keep class androidx.core.content.FileProvider { *; }
-keep class androidx.core.splashscreen.** { *; }

# Preserve clean stack traces for Play Console crash reporting
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
