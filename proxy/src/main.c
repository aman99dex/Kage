#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <signal.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include "router.h"
#include "keystore.h"
#include "forward.h"
#include "logger.h"

#define PORT        8080
#define BACKLOG     128
#define BUFFER_SIZE 4096

static volatile sig_atomic_t g_reload = 0;
static void on_sighup(int s) { (void)s; g_reload = 1; }

static void write_pid_file(const char *path) {
    FILE *f = fopen(path, "w");
    if (!f) { perror("pid file"); return; }
    fprintf(f, "%d\n", getpid());
    fclose(f);
}

static void reload_keys(void) {
    const char *path = getenv("KAGE_KEYS_FILE");
    if (!path) path = "keys.conf";
    keystore_init();
    keystore_load_file(path);
    printf("[reload] keys reloaded from %s\n", path);
    fflush(stdout);
}

int main(void) {
    int sockfd = socket(AF_INET, SOCK_STREAM, 0);
    if (sockfd < 0) { perror("socket"); exit(1); }

    int opt = 1;
    setsockopt(sockfd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family      = AF_INET;
    addr.sin_port        = htons(PORT);
    addr.sin_addr.s_addr = INADDR_ANY;

    if (bind(sockfd, (struct sockaddr*)&addr, sizeof(addr)) < 0) { perror("bind"); exit(1); }
    if (listen(sockfd, BACKLOG) < 0) { perror("listen"); exit(1); }

    /* write PID so Node API can send SIGHUP for key reloads */
    const char *pid_path = getenv("KAGE_PID_FILE");
    if (!pid_path) pid_path = "kage.pid";
    write_pid_file(pid_path);

    keystore_init();
    forward_init();
    logger_init();

    /* hardcoded dev keys — real keys loaded from keys.conf */
    keystore_add("kage-test-123", 5);
    keystore_add("kage-prod-456", 100);

    /* load keys written by the Node API */
    const char *keys_path = getenv("KAGE_KEYS_FILE");
    if (!keys_path) keys_path = "keys.conf";
    keystore_load_file(keys_path);

    signal(SIGCHLD, SIG_IGN);

    /*
     * Use sigaction() not signal() for SIGHUP.
     * signal() on macOS sets SA_RESTART by default — accept() would silently
     * restart after the signal instead of returning EINTR, so we'd never
     * see the reload flag. sa_flags = 0 disables SA_RESTART.
     */
    struct sigaction sa;
    sa.sa_handler = on_sighup;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = 0;
    sigaction(SIGHUP, &sa, NULL);

    printf("kage listening on port %d\n", PORT);

    while (1) {
        struct sockaddr_in client_addr;
        socklen_t client_len = sizeof(client_addr);

        int client_sockfd = accept(sockfd, (struct sockaddr*)&client_addr, &client_len);

        if (client_sockfd < 0) {
            /* SIGHUP interrupts accept() with EINTR — use it to reload keys */
            if (errno == EINTR && g_reload) { g_reload = 0; reload_keys(); }
            else perror("accept");
            continue;
        }

        pid_t pid = fork();
        if (pid < 0) { perror("fork"); close(client_sockfd); continue; }

        if (pid == 0) {
            close(sockfd);

            char buffer[BUFFER_SIZE];
            memset(buffer, 0, sizeof(buffer));
            int bytes = read(client_sockfd, buffer, sizeof(buffer) - 1);
            if (bytes > 0) handle_request(client_sockfd, buffer);

            close(client_sockfd);
            _exit(0);
        }

        close(client_sockfd);
    }
}
