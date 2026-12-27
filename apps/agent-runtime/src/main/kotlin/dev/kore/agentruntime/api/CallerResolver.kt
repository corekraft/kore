package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import jakarta.servlet.http.HttpServletRequest

fun interface CallerResolver {
    fun resolve(request: HttpServletRequest): Caller

    fun isPerson(request: HttpServletRequest): Boolean = false

    fun isFromPersonClient(request: HttpServletRequest): Boolean = false
}
