package dev.kore.bff.flags

import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ProviderEvaluation
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

@SpringBootTest
@ActiveProfiles(AppFlagsHealthIndicator.HEALTH_VIEW_PROFILE)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class AppFlagsReadinessTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    private lateinit var wrapper: AppFlags

    @Autowired
    private lateinit var provider: FeatureProvider

    private val flag = "golden-path-example-banner"
    private val targetingKey = "subject-7f3a-user-key"

    private val mockMvc: MockMvc by lazy {
        MockMvcBuilders.webAppContextSetup(context).build()
    }

    @Test
    fun `the readiness route answers UP and shows the four fields after a good answer`() {
        answer(good())
        wrapper.isOn(flag, "user-1")

        mockMvc.perform(get("/actuator/health/readiness"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("UP"))
            .andExpect(jsonPath("$.components.appFlags.details.last_good_at").isNotEmpty)
            .andExpect(jsonPath("$.components.appFlags.details.failures_in_a_row").value(0))
            .andExpect(jsonPath("$.components.appFlags.details.breaker_open").value(false))
            .andExpect(jsonPath("$.components.appFlags.details.entries").value(1))
    }

    @Test
    fun `the readiness route stays UP with the breaker open after three failures in a row`() {
        answer(transportFailure())
        wrapper.isOn(flag, "user-1")
        wrapper.isOn(flag, "user-2")
        wrapper.isOn(flag, "user-3")

        mockMvc.perform(get("/actuator/health/readiness"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("UP"))
            .andExpect(jsonPath("$.components.appFlags.details.failures_in_a_row").value(3))
            .andExpect(jsonPath("$.components.appFlags.details.breaker_open").value(true))
    }

    @Test
    fun `the readiness route prints no targeting key`() {
        answer(good())
        wrapper.isOn(flag, targetingKey)

        val body = mockMvc.perform(get("/actuator/health/readiness"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.components.appFlags.details.entries").value(1))
            .andReturn()
            .response
            .contentAsString

        assertFalse(body.contains(targetingKey), "the readiness body holds no targeting key")
    }

    private fun answer(evaluation: ProviderEvaluation<Boolean>) {
        Mockito.`when`(
            provider.getBooleanEvaluation(
                ArgumentMatchers.anyString(),
                ArgumentMatchers.anyBoolean(),
                ArgumentMatchers.any(),
            ),
        ).thenReturn(evaluation)
    }

    private fun good(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(true).variant("on").reason("TARGETING_MATCH").build()

    private fun transportFailure(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>()
            .value(false)
            .errorCode(ErrorCode.GENERAL)
            .errorMessage("general error for flag: $flag; Connection refused")
            .build()

    @TestConfiguration
    class WrapperConfiguration {
        @Bean
        fun featureProvider(): FeatureProvider = Mockito.mock(FeatureProvider::class.java)

        @Bean
        fun flagWrapper(provider: FeatureProvider): AppFlags = AppFlags(provider) { start }
    }

    companion object {
        private val start: Instant = Instant.parse("2026-12-18T10:00:00Z")
        private val directory: Path = Files.createTempDirectory("kore-flags-readiness")

        @JvmStatic
        @DynamicPropertySource
        fun flagsDirectory(registry: DynamicPropertyRegistry) {
            Files.writeString(directory.resolve("flags.json"), "{\"golden-path-example-banner\": true}")
            registry.add("kore.flags.directory") { directory.toString() }
        }
    }
}
