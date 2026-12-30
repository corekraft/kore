package dev.kore.agentruntime.config

import org.springframework.boot.context.properties.bind.Binder
import org.springframework.context.annotation.Condition
import org.springframework.context.annotation.ConditionContext
import org.springframework.core.type.AnnotatedTypeMetadata

abstract class SettingSetCondition(private val setting: String) : Condition {
    override fun matches(context: ConditionContext, metadata: AnnotatedTypeMetadata): Boolean =
        Binder.get(context.environment).bind(setting, String::class.java).orElse(null)?.isNotBlank() == true
}

class GrantsWorkerIdentityCondition : SettingSetCondition("agent-runtime.grants.base-url")

class GrantsSignInCondition : SettingSetCondition("agent-runtime.grants.client-id")
