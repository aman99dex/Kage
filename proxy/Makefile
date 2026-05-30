CC     = gcc
CFLAGS = -Wall -Wextra -I./src
SRC    = src/main.c src/router.c src/headers.c src/keystore.c
OUT    = build/kage

all: $(OUT)

$(OUT): $(SRC)
	$(CC) $(CFLAGS) -o $(OUT) $(SRC)

clean:
	rm -f $(OUT)
