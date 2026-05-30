#ifndef FORWARD_H
#define FORWARD_H

void forward_init(void);
void forward_to_openai(int client_fd, const char *buffer, const char *kage_key);

#endif
