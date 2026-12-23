package dev.kore.agentruntime.config

import dev.kore.agentruntime.sandbox.ClaudeCodeSignIn
import dev.kore.agentruntime.sandbox.NoSignIn
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SignInPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class SignInConfiguration {
    @Bean
    fun signInPort(cluster: SandboxCluster): SignInPort =
        if (cluster is SandboxActions) ClaudeCodeSignIn(cluster) else NoSignIn
}
