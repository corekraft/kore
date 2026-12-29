package dev.kore.grants.caller

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Configuration
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

val CALLER_CHECKED_ROUTES: List<String> = listOf(
    "/api/v1/grant-requests",
    "/api/v1/grant-requests/**",
    "/api/v1/grants",
    "/api/v1/grants/**",
    "/api/v1/approval-policies/**",
)

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = [CALLER_CHECK_PROPERTY], havingValue = "true")
class CallerCheckWebConfig(private val check: CallerCheck) : WebMvcConfigurer {
    override fun addInterceptors(registry: InterceptorRegistry) {
        registry.addInterceptor(CallerCheckInterceptor(check)).addPathPatterns(CALLER_CHECKED_ROUTES)
    }
}
