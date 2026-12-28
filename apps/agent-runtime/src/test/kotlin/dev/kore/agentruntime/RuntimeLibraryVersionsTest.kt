package dev.kore.agentruntime

import com.fasterxml.jackson.core.json.PackageVersion as JacksonCorePackageVersion
import com.fasterxml.jackson.databind.cfg.PackageVersion as JacksonDatabindPackageVersion
import org.apache.catalina.util.ServerInfo
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RuntimeLibraryVersionsTest {
    @Test
    fun `the Tomcat on the runtime classpath is no older than the pinned release`() {
        val version = ServerInfo.getServerNumber()

        assertTrue(
            isAtLeast(version, "11.0.30"),
            "Tomcat on the runtime classpath is $version. Raise the Spring Boot version in build.gradle.kts to a release that brings Tomcat 11.0.30 or newer.",
        )
    }

    @Test
    fun `the Jackson 2 core and databind on the runtime classpath are no older than the pinned release`() {
        val core = JacksonCorePackageVersion.VERSION.toString()
        val databind = JacksonDatabindPackageVersion.VERSION.toString()

        assertTrue(
            isAtLeast(core, "2.22.3"),
            "Jackson core on the runtime classpath is $core. Pin com.fasterxml.jackson artifacts to 2.22.3 or newer in build.gradle.kts.",
        )
        assertTrue(
            isAtLeast(databind, "2.22.3"),
            "Jackson databind on the runtime classpath is $databind. Pin com.fasterxml.jackson artifacts to 2.22.3 or newer in build.gradle.kts.",
        )
    }

    private fun isAtLeast(actual: String, minimum: String): Boolean {
        val have = actual.split(".").map { it.toInt() }
        val need = minimum.split(".").map { it.toInt() }
        val firstDifference = have.zip(need).firstOrNull { (a, b) -> a != b }
            ?: return have.size >= need.size
        return firstDifference.first > firstDifference.second
    }
}
