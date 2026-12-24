package dev.kore.agentruntime.access

import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxView

data class Caller(val id: String, val suborg: String, val steers: Set<String>)

object Visibility {
    fun canSee(caller: Caller, view: SandboxView): Boolean = canSee(caller, view.suborg, view.holder, view.id)

    fun canSee(caller: Caller, suborg: String, holder: String?, id: String): Boolean =
        suborg == caller.suborg && (holder == caller.id || id in caller.steers)

    fun filter(caller: Caller, views: List<SandboxView>): List<SandboxView> = views.filter { canSee(caller, it) }

    fun require(caller: Caller, view: SandboxView): SandboxView =
        if (canSee(caller, view)) view else throw SandboxNotFound(view.id)
}
