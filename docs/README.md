# Documentation

This index distinguishes current application documentation from reports retained from a previous edition. For implementation questions, start with the current guides and the code under `museum/`.

## Current Guides

| Document                                                 | Contents                                                                                     |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [Engineering decisions](18-engineering-decisions.md)     | Architecture, technical decisions, performance, and validation status for the current visit. |
| [Maintenance](17-maintenance-guide.md)                   | Structure, data, assets, rights, and common maintenance tasks.                               |
| [Motion design](motion-design.md)                        | Shared timing, transitions, and reduced motion in the museum interface.                      |
| [Testing and validation](12-testing-and-validation.md)   | Available commands, automated coverage, and testing limitations.                             |
| [Curatorial vision](curatorial-vision.md)                | Museum concept and interpretive organization of the visit.                                   |
| [Code documentation](code-documentation.md)              | Conventions for documenting modules and data.                                                |
| [Visit benchmark](../scripts/museum-benchmark/README.md) | Procedure for desktop and mobile measurements.                                               |

## Reference Materials

- `diagrams/`: architecture and interaction diagrams. Some describe the previous prototype; check the current entry point before using them as implementation guidance.
- `tables/`, `figures/`, and `benchmarks/`: metrics, results, and supporting materials. Results depend on the device and documented protocol.
- `review/`: reference images of the visit.

## Previous-Edition Reports

Chapters `00`–`11` and `13`–`16` were written for a previous edition, primarily the static r128 application. They are retained as a historical record and research material; some paths, technologies, workflows, and metrics no longer describe the current application. For current information, consult `README.md`, the current guides above, and the code under `museum/`.
