# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Keep custom Blockit Capacitor plugin and reflection-invoked methods/callbacks for release R8 builds
-keep @com.getcapacitor.annotation.CapacitorPlugin public class com.fluxos.blockit.** {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
}
-keep public class com.fluxos.blockit.BlockitBlockerPlugin { *; }
