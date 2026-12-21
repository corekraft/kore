package dev.kore.agentruntime.access

import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxView

data class Caller(val id: String, val suborg: String, val steers: Set<String>)

object Visibility {
    fun canSee(caller: Caller, view: SandboxView): Boolean =
        view.suborg == caller.suborg && (view.holder == caller.id || view.id in caller.steers)

    fun filter(caller: Caller, views: List<SandboxView>): List<SandboxView> = views.filter { canSee(caller, it) }

    fun require(caller: Caller, view: SandboxView): SandboxView =
        if (canSee(caller, view)) view else throw SandboxNotFound(view.id)
}
