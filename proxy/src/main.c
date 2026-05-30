#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include "router.h"
#include "keystore.h"

#define PORT 8080
#define BACKLOG 128
#define BUFFER_SIZE 4096

int main() {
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

    keystore_init();
    keystore_add("kage-test-123", 5);    /* 5 req/min  — for testing rate limits */
    keystore_add("kage-prod-456", 100);  /* 100 req/min — normal tier            */

    signal(SIGCHLD, SIG_IGN);  /* auto-reap children, no zombies */

    printf("kage listening on port %d\n", PORT);

    while (1) {
        struct sockaddr_in client_addr;
        socklen_t client_len = sizeof(client_addr);

        int client_sockfd = accept(sockfd, (struct sockaddr*)&client_addr, &client_len);
        if (client_sockfd < 0) { perror("accept"); continue; }

        pid_t pid = fork();
        if (pid < 0) { perror("fork"); close(client_sockfd); continue; }

        if (pid == 0) {
            /* child: handle this connection */
            close(sockfd);

            char buffer[BUFFER_SIZE];
            memset(buffer, 0, sizeof(buffer));
            int bytes = read(client_sockfd, buffer, sizeof(buffer) - 1);
            if (bytes > 0) handle_request(client_sockfd, buffer);

            close(client_sockfd);
            _exit(0);
        }

        /* parent: done with this client socket, go accept the next */
        close(client_sockfd);
    }
}
