# Movie Night research model

The checked-in catalog runs as-is with Node. Each JSONL row stores the display title, year, IMDb identifier, language, minutes, genres, director, principal cast, short overview, adjusted quality ×100, popularity ×100, rating support, role, encoded factors, fixed 3D location and search aliases. Rows are split every 2,000 films for review. Preserve their order across releases. The first 112 slots keep existing IDs, including ten retired titles readable on older ballots. Only English and Hindi features released since 1960 are searchable.

## Rebuild offline

Use Python 3.12 with numpy, scipy, pandas and scikit-learn. Put these inputs outside the repository. The source datasets update over time, so a fresh download can produce different results.

- Extract [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/) into ml-32m/ under the data directory.
- Save the [TMDB metadata and keywords snapshot](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies) as asaniczka.zip. This run used the Dec 22, 2026 snapshot.
- Save the [TMDB credits snapshot](https://www.kaggle.com/datasets/alanvourch/tmdb-movies-daily-updates) as av.zip. This run used the Dec 20, 2026 snapshot.

Run `OPENBLAS_NUM_THREADS=3 OMP_NUM_THREADS=3 python model/train.py /path/to/data` at the repository root, then `npm test`. The script caches intermediate arrays in the input directory. To refit only the rating factors and map positions for the checked-in catalog, add --ratings-only. That mode needs MovieLens but neither TMDB snapshot. Use --cached only with a trusted cache produced by this script. Review ID continuity and dataset changes before publishing. Keep raw datasets, user ratings, caches, site secrets and live records outside Git.

## Selection

The offline fit uses 28,190,886 matched ratings. It subtracts each user's mean rating and then each film's remaining mean, so the factors describe who a film appeals to and quality is scored separately. Thinly rated films are damped before the sparse item-by-user matrix is factored into 32 dimensions. Forty latent text dimensions come from TF-IDF on overviews and keywords. The projection uses three components of the centered combined matrix, clipping long radii. Maps show approximate proximity. Clustering uses full pair similarities.

With strong ratings support the similarity weights approach 45% rating patterns, 40% text and 15% genre and director. Sparse pairs rely more on text and genre. The opening mix samples recognizable films. Later ballots adapt to votes. Each voter gets a local weighted estimate over up to seven nearby films. Votes use the same scale regardless of viewing history. Movie popularity within the original language is a rough proxy for familiarity. The app does not ask who has seen a film.

The final ranking excludes the ballot and considers well-reviewed movies at any level of popularity. The seed role marks ballot films, gem marks lesser-known films and popular marks those in between. All three can be revealed with adjusted quality of at least 6.66. Age certificates are not used as a filter. The app does not judge whether a film is new to the group. Minimum support guards against noisy ratings but reduces coverage for new releases, especially after the October 2023 MovieLens cutoff. Group fit combines 68% mean and 32% lowest estimated preference. The base score combines 0.65 times group fit, 0.22 times quality and 0.08 times rating confidence. Popularity neither helps nor hurts. After the first pick in each batch, a new primary genre earns 0.10 and any previously unrepresented genre earns 0.045. Language, decade and similarity adjustments encourage variety. The bonuses are soft preferences, so strong matches can share a genre. Ranking weights are heuristics. Simulated games check behavior without measuring real-world predictive accuracy. Each person sees explanations based on their own votes only. An explanation looks at the three closest films that person liked and names a shared director first, then distinctive genres, then a similar audience. Common genres such as drama come last.

## Credits and terms

MovieLens features and their transformations remain subject to the MovieLens 32M conditions included below. This is a private, noncommercial research prototype. F. Maxwell Harper and Joseph A. Konstan. 2015. [The MovieLens Datasets, History and Context](https://doi.org/10.1145/2827872). ACM Transactions on Interactive Intelligent Systems 5, 4, Article 19.

Metadata, short overview excerpts and credits come from TMDB via the snapshots above. This product uses the TMDB API but is not endorsed or certified by TMDB. [TMDB logo](https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg). Posters are loaded by the browser from Metahub.

Usage License
=============

Neither the University of Minnesota nor any of the researchers involved can guarantee the correctness of the data, its suitability for any particular purpose, or the validity of results based on the use of the data set. The data set may be used for any research purposes under the following conditions:

* The user may not state or imply any endorsement from the University of Minnesota or the GroupLens Research Group.
* The user must acknowledge the use of the data set in publications resulting from the use of the data set (see below for citation information).
* The user may redistribute the data set, including transformations, so long as it is distributed under these same license conditions.
* The user may not use this information for any commercial or revenue-bearing purposes without first obtaining permission from a faculty member of the GroupLens Research Project at the University of Minnesota.
* The executable software scripts are provided "as is" without warranty of any kind, either expressed or implied, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose. The entire risk as to the quality and performance of them is with you. Should the program prove defective, you assume the cost of all necessary servicing, repair or correction.

In no event shall the University of Minnesota, its affiliates or employees be liable to you for any damages arising out of the use or inability to use these programs (including but not limited to loss of data or data being rendered inaccurate).

If you have any further questions or comments, please email <grouplens-info@umn.edu>


