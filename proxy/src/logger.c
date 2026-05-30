#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <fcntl.h>
#include <unistd.h>
#include "logger.h"

#define DEFAULT_LOG "kage.log"
#define LINE_MAX    256

/*
 * File descriptor opened once in the parent before fork().
 * Children inherit it. O_APPEND makes each write() atomic at the OS
 * level for lines under PIPE_BUF (4096 bytes), so no lock needed.
 */
static int log_fd = -1;

void logger_init(void) {
    const char *path = getenv("KAGE_LOG_FILE");
    if (!path) path = DEFAULT_LOG;
    log_fd = open(path, O_WRONLY | O_CREAT | O_APPEND, 0644);
    if (log_fd < 0) perror("logger: open");
    else { printf("logging to %s\n", path); fflush(stdout); }
}

void log_usage(const char *key, int prompt, int completion) {
    char ts[32];
    time_t now = time(NULL);
    strftime(ts, sizeof(ts), "%Y-%m-%dT%H:%M:%SZ", gmtime(&now));

    printf("[usage] %s key=%s prompt=%d completion=%d total=%d\n",
           ts, key, prompt, completion, prompt + completion);

    if (log_fd < 0) return;

    char line[LINE_MAX];
    int len = snprintf(line, sizeof(line),
        "%s key=%s prompt=%d completion=%d total=%d\n",
        ts, key, prompt, completion, prompt + completion);

    write(log_fd, line, len);
}
