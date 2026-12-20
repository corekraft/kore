package dev.kore.lanes.api

import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

class TokenUrlTest {
    private val contracts: List<File> = loadContracts()

    @Test
    fun `finds the contracts under the api folder to check`() {
        assertThat(contracts.map { it.name })
            .describedAs("contracts under $API_DIR. Add the OpenAPI file to $API_DIR.")
            .isNotEmpty()
    }

    @Test
    fun `refuses a contract that names the vendor host anywhere in its text`() {
        val named = contracts.filter { it.readText().contains(VENDOR_HOST_WORD, ignoreCase = true) }
        assertThat(named.map { it.name })
            .describedAs("contracts that name the vendor host. Replace the token URL of each with $TOKEN_URL.")
            .isEmpty()
    }

    @Test
    fun `gives each contract the relative token URL the environment resolves`() {
        contracts.forEach { file ->
            assertThat(tokenUrlOf(file))
                .describedAs("token URL of ${file.name}. Set it to $TOKEN_URL.")
                .isEqualTo(TOKEN_URL)
        }
    }

    @Test
    fun `says in the scheme description that the environment resolves the token URL`() {
        contracts.forEach { file ->
            assertThat(schemeDescriptionOf(file))
                .describedAs("description of the oauth2 scheme of ${file.name}. Say that the environment resolves the token URL.")
                .contains("environment resolves")
        }
    }

    private fun tokenUrlOf(file: File): String = oauth2Of(file)["flows"].asMap()
        .let { flows -> flows.getValue("clientCredentials").asMap()["tokenUrl"].toString() }

    private fun schemeDescriptionOf(file: File): String = oauth2Of(file)["description"].toString()

    private fun oauth2Of(file: File): Map<String, Any?> {
        val document = Yaml().load<Any?>(file.readText()) as Map<*, *>
        val components = document["components"] as Map<*, *>
        val schemes = components["securitySchemes"] as Map<*, *>
        return (schemes["oauth2"] as Map<*, *>).entries.associate { it.key.toString() to it.value }
    }

    private fun Any?.asMap(): Map<String, Any?> =
        (this as? Map<*, *>)?.entries?.associate { it.key.toString() to it.value }
            ?: error("The contract has no object where the test expects one. Add the security scheme to the contract in $API_DIR.")

    private companion object {
        const val API_DIR = "api"
        const val VENDOR_HOST_WORD = "keycloak"
        const val TOKEN_URL = "/oauth2/token"

        fun loadContracts(): List<File> {
            val folder = File(API_DIR)
            val files = folder.listFiles { file -> file.name.endsWith(".openapi.yaml") }
            checkNotNull(files) {
                "No API folder at ${folder.absolutePath}. Run the tests from apps/lanes, where the api folder sits."
            }
            return files.sortedBy { it.name }
        }
    }
}
