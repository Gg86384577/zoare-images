# 正式版會把沒用到的程式刪掉、名字縮短；規則引擎從 C 那邊叫得到的要留著原本的名字
-keep class com.dokar.quickjs.** { *; }
-dontwarn org.slf4j.**
-dontwarn org.bouncycastle.**
-dontwarn org.conscrypt.**
-dontwarn org.openjsse.**
