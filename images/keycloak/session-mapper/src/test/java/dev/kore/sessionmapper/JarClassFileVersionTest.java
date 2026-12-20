package dev.kore.sessionmapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import org.junit.jupiter.api.Test;

final class JarClassFileVersionTest {

    private static final String SESSION_MAPPER_JAR_PROPERTY = "session.mapper.jar";
    private static final int KEYCLOAK_IMAGE_JAVA_MAJOR_VERSION = 21;
    private static final int CLASS_FILE_VERSION_OFFSET_FROM_JAVA_MAJOR = 44;
    private static final int CLASS_FILE_MAGIC = 0xCAFEBABE;

    @Test
    void everyClassInTheJarTargetsTheJavaOfTheKeycloakImage() throws IOException {
        int expectedMajorVersion =
                CLASS_FILE_VERSION_OFFSET_FROM_JAVA_MAJOR + KEYCLOAK_IMAGE_JAVA_MAJOR_VERSION;
        List<String> classesOfAnotherVersion = new ArrayList<>();
        int classCount = 0;
        try (JarFile jar = new JarFile(sessionMapperJar().toFile())) {
            for (JarEntry entry : jar.stream().toList()) {
                if (entry.getName().endsWith(".class")) {
                    classCount++;
                    int majorVersion = classFileMajorVersion(jar, entry);
                    if (majorVersion != expectedMajorVersion) {
                        classesOfAnotherVersion.add(
                                entry.getName() + " has class file version " + majorVersion);
                    }
                }
            }
        }
        assertTrue(
                classCount > 0,
                "The jar has no class file. Run `mise run test-session-mapper`, which builds the jar before it runs the tests.");
        assertEquals(
                List.of(),
                classesOfAnotherVersion,
                "Each class must have class file version "
                        + expectedMajorVersion
                        + ", the version of Java "
                        + KEYCLOAK_IMAGE_JAVA_MAJOR_VERSION
                        + " that the Keycloak image runs. Set `options.release` of compileJava in `images/keycloak/session-mapper/build.gradle.kts` to "
                        + KEYCLOAK_IMAGE_JAVA_MAJOR_VERSION
                        + ".");
    }

    private static Path sessionMapperJar() {
        String jar = System.getProperty(SESSION_MAPPER_JAR_PROPERTY);
        if (jar == null) {
            throw new IllegalStateException(
                    "No system property `"
                            + SESSION_MAPPER_JAR_PROPERTY
                            + "` names the jar. Run `mise run test-session-mapper`, which sets it in `build.gradle.kts`.");
        }
        return Path.of(jar);
    }

    private static int classFileMajorVersion(JarFile jar, JarEntry entry) throws IOException {
        try (InputStream in = jar.getInputStream(entry);
                DataInputStream data = new DataInputStream(in)) {
            int magic = data.readInt();
            if (magic != CLASS_FILE_MAGIC) {
                throw new IllegalStateException(
                        entry.getName() + " does not start with the class file magic number. The jar is corrupt. Run `gradle -p images/keycloak/session-mapper clean jar` to rebuild it.");
            }
            data.readUnsignedShort();
            return data.readUnsignedShort();
        }
    }
}
