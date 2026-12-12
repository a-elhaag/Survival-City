# Builds the C++ engine and runs it. Cloud Run sets PORT; set ALLOW_ORIGIN to the GitHub Pages site.
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends g++ make && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY engine/ engine/
RUN make -C engine

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/* \
    && useradd --system app
COPY --from=build /app/engine/build/survival_server /usr/local/bin/survival_server
USER app
# The client paces the disasters, so the server's own timer is off.
CMD ["survival_server", "--host=0.0.0.0", "--interval=0"]
