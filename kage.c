#include<stdio.h>
#include<stdlib.h>
#include<string.h>
#include<unistd.h>
#include<arpa/inet.h>
#include<sys/socket.h>

/* 
An HTTP server does 5 things in order, every time:

  1. Create a socket         — get a "phone line"
  2. Bind                    — assign your phone number (IP + port)
  3. Listen                  — pick up the phone, wait for calls
  4. Accept                  — answer a specific call
  5. Read / Write            — talk (receive request, send response)

*/

int main(){

    int sockfd = socket(AF_INET, SOCK_STREAM, 0);
    if(sockfd<0){
        perror("socket error");
        exit(-1);
    }
    struct sockaddr_in addr;
    memset((&addr),0,sizeof(addr));
    
    addr.sin_family = AF_INET;         // IPv4
    addr.sin_port = htons(8080);       // port number, htons is "host to network short", converts to big-endian 
    addr.sin_addr.s_addr = INADDR_ANY; // which IP to listen on

    int bind_result = bind(sockfd, (struct sockaddr*)&addr, sizeof(addr));//sockadd not sockaddr_in, so we need to cast it
    if(bind_result<0){
        perror("bind error");
        exit(-1);
    }
    int listen_result = listen(sockfd, 128); // backlog of 128, max number of pending connections
    if(listen_result<0){
        perror("listen error");
        exit(-1);
    }

    while(1){
       
        struct sockaddr_in client_addr;
        socklen_t client_addr_len = sizeof(client_addr);
        int client_sockfd = accept(sockfd, (struct sockaddr*)&client_addr, &client_addr_len);
        if(client_sockfd<0){
            perror("accept error");
            continue; // if accept fails, we just continue to the next iteration to accept another connection
        }
        printf("Accepted connection from %s:%d\n", inet_ntoa(client_addr.sin_addr), ntohs(client_addr.sin_port));
        char buffer[4096];
        memset(buffer, 0, sizeof(buffer));
        int bytes_read = read(client_sockfd, buffer, sizeof(buffer)-1); // read request
        char *response = "HTTP/1.1 200 OK\r\n"
                   "Content-Length: 13\r\n"
                   "\r\n"
                   "Hello, World!";
        printf("Request:\n%s\n", buffer);           
        write(client_sockfd, response, strlen(response));
        close(client_sockfd); // close the connection after responding
    }

} 