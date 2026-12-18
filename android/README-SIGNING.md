# Release signing (personal sideload)

Signing material is **not** in git. Use the Project store copy:

- Directory: Project store `internal/keystore/`
- Files: `worddeck-release.jks`, `keystore.properties` (and `README.md`)

## Local rebuild

1. Copy into the Android project (paths are gitignored):

```bash
mkdir -p android/keystore
cp /path/to/internal/keystore/worddeck-release.jks android/keystore/worddeck-release.jks
cp /path/to/internal/keystore/keystore.properties android/keystore.properties
```

2. From the repo root (Node scripts work on Windows and Unix; release build runs
   `java -jar android/gradle/wrapper/gradle-wrapper.jar`, so a JDK on `JAVA_HOME`/PATH is required):

```
npm run build:apk
```

Output: `android/app/build/outputs/apk/release/app-release.apk`

**Do not** commit `*.jks`, `*.keystore`, `android/keystore/`, or `keystore.properties`.
