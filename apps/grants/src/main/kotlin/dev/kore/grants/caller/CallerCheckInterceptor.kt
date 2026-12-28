package dev.kore.grants.caller

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.web.servlet.HandlerInterceptor

const val CALLER_ATTRIBUTE = "dev.kore.grants.caller"

class CallerCheckInterceptor(private val check: CallerCheck) : HandlerInterceptor {
    override fun preHandle(request: HttpServletRequest, response: HttpServletResponse, handler: Any): Boolean {
        request.setAttribute(CALLER_ATTRIBUTE, check.resolve(request.getHeader(HttpHeaders.AUTHORIZATION)))
        return true
    }
}
