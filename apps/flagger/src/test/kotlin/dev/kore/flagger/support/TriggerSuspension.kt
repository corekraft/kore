package dev.kore.flagger.support

import org.springframework.jdbc.core.simple.JdbcClient

fun JdbcClient.withTriggersOff(table: String, action: () -> Unit) {
    sql("ALTER TABLE $table DISABLE TRIGGER USER").update()
    try {
        action()
    } finally {
        sql("ALTER TABLE $table ENABLE TRIGGER USER").update()
    }
}
