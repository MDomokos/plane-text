# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
# window.PlaneTextNative (MainActivity.kt) is called from the page only, so R8
# sees no callers. The release build uses just the .pro files in this project,
# not AGP's default rules, so the usual JavascriptInterface keep is not implied.
-keepclassmembers class io.github.mdomokos.planetext.MainActivity$Bridge {
  @android.webkit.JavascriptInterface public <methods>;
}
