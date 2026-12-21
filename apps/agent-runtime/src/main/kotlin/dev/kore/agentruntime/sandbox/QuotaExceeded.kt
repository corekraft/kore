package dev.kore.agentruntime.sandbox

class QuotaExceeded(val suborg: String, val quota: Int) :
    RuntimeException("blocked: quota of $quota agent sandboxes reached for suborg $suborg")
