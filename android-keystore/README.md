# Clave de firma del APK de prueba

`debug.keystore` es una clave **de depuración** (contraseña `android`, alias `androiddebugkey`),
como la que Android Studio crea en cada PC. No es secreta y no sirve para publicar en Google Play.

El workflow `APK Android` agrega a `android/app/build.gradle` una configuración que firma el APK debug con esta clave. Así todos los
APK salen firmados con la misma clave y se pueden instalar encima del anterior sin desinstalar.

No la cambies: si se cambia, habrá que desinstalar la app una vez para instalar la siguiente versión.
