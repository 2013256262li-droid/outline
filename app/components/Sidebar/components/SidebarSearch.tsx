import {
    SearchIcon,
    CloseIcon,
    DocumentIcon,
    CollectionIcon,
    FolderIcon,
} from "outline-icons";
import { observer } from "mobx-react";
import {
    useState,
    useCallback,
    useEffect,
    useRef,
    useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import styled from "styled-components";
import { useHistory, useLocation } from "react-router-dom";
import {
    isModKey,
    shortcutSeparator,
    metaDisplay,
} from "@shared/utils/keyboard";
import Icon from "@shared/components/Icon";
import { s, depths } from "@shared/styles";
import Flex from "~/components/Flex";
import useStores from "~/hooks/useStores";
import {
    documentPath,
    collectionPath,
    searchPath,
} from "~/utils/routeHelpers";
import DelayedMount from "~/components/DelayedMount";
import PlaceholderText from "~/components/PlaceholderText";
import Text from "@shared/components/Text";
import usePersistedState from "~/hooks/usePersistedState";
import useKeyDown from "~/hooks/useKeyDown";
import escapeHtml from "escape-html";
import type Collection from "~/models/Collection";

const SEARCH_DEBOUNCE_MS = 200;
const MAX_RESULTS = 10;
const MAX_COLLECTION_RESULTS = 3;

type SearchResultType = "document" | "collection";

interface SearchResultItem {
    id: string;
    type: SearchResultType;
    title: string;
    icon?: string | null;
    color?: string | null;
    initial?: string;
    path: string;
    isDraft?: boolean;
    collection?: {
        id: string;
        name: string;
        icon?: string | null;
        color?: string | null;
    } | null;
}

function highlightText(text: string, query: string): string {
    if (!query.trim()) {
        return escapeHtml(text);
    }

    const escapedQuery = escapeHtml(query);
    const escapedText = escapeHtml(text);
    const regex = new RegExp(
        `(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`,
        "gi"
    );

    return escapedText.replace(regex, "<mark>$1</mark>");
}

function getCollectionInfo(
    collectionId: string | undefined | null,
    collections: Collection[]
): { id: string; name: string; icon?: string | null; color?: string | null } | null {
    if (!collectionId) {
        return null;
    }

    const collection = collections.find((col) => col.id === collectionId);
    if (!collection) {
        return null;
    }

    return {
        id: collection.id,
        name: collection.name,
        icon: collection.icon,
        color: collection.color,
    };
}

function SidebarSearch() {
    const { t } = useTranslation();
    const { documents, collections } = useStores();
    const history = useHistory();
    const location = useLocation();
    const inputRef = useRef<HTMLInputElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const [searchQuery, setSearchQuery] = usePersistedState<string>(
        "sidebar-search-query",
        ""
    );
    const [isFocused, setIsFocused] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(0);
    const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
    const [hasSearched, setHasSearched] = useState(false);

    const debounceRef = useRef<NodeJS.Timeout | null>(null);
    const isNavigatingRef = useRef(false);

    const handleFocusSearch = useCallback(
        (ev: KeyboardEvent) => {
            if (isModKey(ev) && document.activeElement !== inputRef.current) {
                ev.preventDefault();
                inputRef.current?.focus();
                inputRef.current?.select();
            }
        },
        []
    );

    useKeyDown("f", handleFocusSearch);
    useKeyDown("k", handleFocusSearch);

    useEffect(() => {
        isNavigatingRef.current = false;
        if (searchQuery && hasSearched && !isFocused) {
            setSearchResults([]);
            setHasSearched(false);
            setHighlightedIndex(0);
            setIsSearching(false);
        }
    }, [location.pathname]);

    const performSearch = useCallback(
        async (query: string) => {
            if (!query.trim()) {
                setSearchResults([]);
                setIsSearching(false);
                setHasSearched(false);
                return;
            }

            setIsSearching(true);
            setHasSearched(true);

            try {
                const trimmedQuery = query.trim();

                const matchedCollections = collections.all.filter((col) =>
                    col.name.toLowerCase().includes(trimmedQuery.toLowerCase())
                );

                let documentResults: SearchResultItem[] = [];

                try {
                    const results = await documents.searchTitles({
                        query: trimmedQuery,
                        limit: MAX_RESULTS,
                    });

                    documentResults = results
                        .slice(0, MAX_RESULTS)
                        .map((result) => {
                            const doc = documents.get(result.id);
                            if (!doc) {
                                return null;
                            }

                            return {
                                id: result.id,
                                type: "document" as const,
                                title: doc.titleWithDefault,
                                icon: doc.icon,
                                color: doc.color,
                                initial: doc.initial,
                                path: documentPath(doc),
                                isDraft: doc.isDraft,
                                collection: getCollectionInfo(doc.collectionId, collections.all),
                            };
                        })
                        .filter((item): item is SearchResultItem => item !== null);
                } catch (error) {
                    console.error("Document search failed:", error);
                }

                const collectionResults: SearchResultItem[] = matchedCollections
                    .slice(0, MAX_COLLECTION_RESULTS)
                    .map((col) => ({
                        id: col.id,
                        type: "collection" as const,
                        title: col.name,
                        icon: col.icon,
                        color: col.color,
                        initial: col.name.charAt(0).toUpperCase(),
                        path: collectionPath(col),
                        collection: null,
                    }));

                const allResults = [
                    ...collectionResults,
                    ...documentResults,
                ].slice(0, MAX_RESULTS);

                setSearchResults(allResults);
                setHighlightedIndex(0);
            } catch (error) {
                console.error("Search failed:", error);
                setSearchResults([]);
            } finally {
                setIsSearching(false);
            }
        },
        [documents, collections]
    );

    const handleSearchChange = useCallback(
        (ev: React.ChangeEvent<HTMLInputElement>) => {
            const query = ev.target.value;
            setSearchQuery(query);
            setHighlightedIndex(0);

            if (debounceRef.current) {
                clearTimeout(debounceRef.current);
            }

            if (!query.trim()) {
                setSearchResults([]);
                setIsSearching(false);
                setHasSearched(false);
                return;
            }

            debounceRef.current = setTimeout(() => {
                void performSearch(query);
            }, SEARCH_DEBOUNCE_MS);
        },
        [setSearchQuery, performSearch]
    );

    const handleClearSearch = useCallback(() => {
        setSearchQuery("");
        setSearchResults([]);
        setIsSearching(false);
        setHasSearched(false);
        setHighlightedIndex(0);
        inputRef.current?.focus();
    }, [setSearchQuery]);

    const handleFocus = useCallback(() => {
        setIsFocused(true);
        if (searchQuery.trim() && !hasSearched) {
            void performSearch(searchQuery);
        }
    }, [searchQuery, hasSearched, performSearch]);

    const handleBlur = useCallback((ev: React.FocusEvent) => {
        const container = containerRef.current;
        const relatedTarget = ev.relatedTarget as HTMLElement | null;

        const isWithinContainer =
            container &&
            relatedTarget &&
            container.contains(relatedTarget);

        if (!isWithinContainer && !isNavigatingRef.current) {
            setIsFocused(false);
        }
    }, []);

    const navigateToResult = useCallback(
        (result: SearchResultItem) => {
            if (!result.path) {
                return;
            }

            isNavigatingRef.current = true;
            setIsFocused(false);
            history.push(result.path);
        },
        [history]
    );

    const handleKeyDown = useCallback(
        (ev: React.KeyboardEvent) => {
            const totalResults = searchResults.length;

            if (ev.key === "ArrowDown") {
                ev.preventDefault();
                if (totalResults > 0) {
                    setHighlightedIndex((prev) =>
                        prev < totalResults - 1 ? prev + 1 : 0
                    );
                }
            } else if (ev.key === "ArrowUp") {
                ev.preventDefault();
                if (totalResults > 0) {
                    setHighlightedIndex((prev) =>
                        prev > 0 ? prev - 1 : totalResults - 1
                    );
                }
            } else if (ev.key === "Enter" && totalResults > 0) {
                ev.preventDefault();
                const result = searchResults[highlightedIndex];
                if (result) {
                    navigateToResult(result);
                }
            } else if (ev.key === "Escape") {
                ev.preventDefault();
                if (searchQuery) {
                    handleClearSearch();
                } else {
                    inputRef.current?.blur();
                    setIsFocused(false);
                }
            }
        },
        [searchResults, highlightedIndex, searchQuery, handleClearSearch, navigateToResult]
    );

    useEffect(() => {
        return () => {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current);
            }
        };
    }, []);

    const showResults = useMemo(() => {
        return isFocused && searchQuery.trim().length > 0;
    }, [isFocused, searchQuery]);

    const hasResults = searchResults.length > 0;
    const showNoResults = hasSearched && !isSearching && !hasResults && searchQuery.trim();

    return (
        <Container ref={containerRef}>
            <SearchWrapper $focused={isFocused}>
                <SearchIcon
                    size={16}
                    color={isFocused ? s("inputBorderFocused") : s("textTertiary")}
                />
                <SearchInput
                    ref={inputRef}
                    type="search"
                    value={searchQuery}
                    onChange={handleSearchChange}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    onKeyDown={handleKeyDown}
                    placeholder={t("Search documents")}
                    aria-label={t("Search documents")}
                    $hasValue={!!searchQuery}
                />
                {searchQuery && (
                    <ClearButton
                        onClick={handleClearSearch}
                        aria-label={t("Clear search")}
                        tabIndex={-1}
                    >
                        <CloseIcon size={14} />
                    </ClearButton>
                )}
            </SearchWrapper>
            {showResults && (
                <ResultsContainer role="listbox" aria-label={t("Search results")}>
                    {isSearching ? (
                        <LoadingPlaceholder />
                    ) : showNoResults ? (
                        <NoResults>
                            <Text type="tertiary" size="small">
                                {t("No results for")}{" "}
                                <Text type="primary" size="small" weight="medium">
                                    {searchQuery}
                                </Text>
                            </Text>
                        </NoResults>
                    ) : hasResults ? (
                        <>
                            {searchResults.map((result, index) => (
                                <ResultItem
                                    key={`${result.type}-${result.id}`}
                                    $highlighted={index === highlightedIndex}
                                    onClick={() => navigateToResult(result)}
                                    onMouseEnter={() => setHighlightedIndex(index)}
                                    role="option"
                                    aria-selected={index === highlightedIndex}
                                >
                                    <ResultIcon>
                                        {result.type === "collection" ? (
                                            result.icon ? (
                                                <Icon
                                                    value={result.icon}
                                                    initial={result.initial}
                                                    color={result.color}
                                                    size={16}
                                                />
                                            ) : (
                                                <CollectionIcon size={16} />
                                            )
                                        ) : result.icon ? (
                                            <Icon
                                                value={result.icon}
                                                initial={result.initial}
                                                color={result.color}
                                                size={16}
                                            />
                                        ) : (
                                            <DocumentIcon size={16} outline={result.isDraft} />
                                        )}
                                    </ResultIcon>
                                    <ResultContent>
                                        <ResultTitle
                                            dangerouslySetInnerHTML={{
                                                __html: highlightText(result.title, searchQuery),
                                            }}
                                        />
                                        {result.collection && (
                                            <ResultContext>
                                                <FolderIcon size={10} />
                                                <ResultContextText>{result.collection.name}</ResultContextText>
                                            </ResultContext>
                                        )}
                                    </ResultContent>
                                    <ResultBadge type="tertiary" size="xsmall">
                                        {result.type === "collection"
                                            ? t("Collection")
                                            : result.isDraft
                                                ? t("Draft")
                                                : t("Document")}
                                    </ResultBadge>
                                </ResultItem>
                            ))}
                        </>
                    ) : null}
                    {hasResults && (
                        <ViewAllLink
                            onClick={() => {
                                isNavigatingRef.current = true;
                                history.push(
                                    searchPath({
                                        query: searchQuery,
                                        ref: "sidebar",
                                    })
                                );
                                setIsFocused(false);
                            }}
                            role="option"
                        >
                            <Text type="primary" size="small" weight="medium">
                                {t("View all results")} →
                            </Text>
                        </ViewAllLink>
                    )}
                </ResultsContainer>
            )}
            {!showResults && !searchQuery && (
                <ShortcutHint>
                    <Text type="tertiary" size="xsmall">
                        {metaDisplay}
                        {shortcutSeparator}K
                    </Text>
                </ShortcutHint>
            )}
        </Container>
    );
}

function LoadingPlaceholder() {
    return (
        <DelayedMount>
            <LoadingWrapper>
                <PlaceholderText style={{ marginLeft: 40, width: "60%" }} />
                <PlaceholderText delay={0.1} style={{ marginLeft: 40, width: "50%" }} />
            </LoadingWrapper>
        </DelayedMount>
    );
}

const Container = styled.div`
  position: relative;
  padding: 8px 12px 0;
`;

const SearchWrapper = styled(Flex) <{ $focused: boolean }>`
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: ${s("backgroundSecondary")};
  border: 1px solid
    ${(props) => (props.$focused ? props.theme.inputBorderFocused : "transparent")};
  border-radius: 6px;
  transition: all 100ms ease;

  &:hover {
    background: ${s("sidebarControlHoverBackground")};
  }
`;

const SearchInput = styled.input<{ $hasValue: boolean }>`
  flex: 1;
  background: none;
  border: none;
  outline: none;
  color: ${s("text")};
  font-size: 14px;
  padding: 2px 0;
  min-width: 0;

  &::placeholder {
    color: ${s("placeholder")};
  }
`;

const ClearButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  background: none;
  border: none;
  cursor: var(--pointer);
  color: ${s("textTertiary")};
  border-radius: 3px;
  transition: all 100ms ease;

  &:hover {
    color: ${s("text")};
    background: ${s("sidebarControlHoverBackground")};
  }
`;

const ResultsContainer = styled.div`
  position: absolute;
  top: 100%;
  left: 12px;
  right: 12px;
  margin-top: 4px;
  background: ${s("menuBackground")};
  border: 1px solid ${s("border")};
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  max-height: 320px;
  overflow-y: auto;
  z-index: ${depths.popover};
`;

const ResultItem = styled.div<{ $highlighted: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  cursor: var(--pointer);
  transition: all 100ms ease;
  background: ${(props) =>
        props.$highlighted ? s("sidebarControlHoverBackground") : "transparent"};

  &:hover {
    background: ${s("sidebarControlHoverBackground")};
  }

  & + & {
    border-top: 1px solid ${s("border")};
  }
`;

const ResultIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: ${s("textSecondary")};
`;

const ResultContent = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`;

const ResultTitle = styled.div`
  font-size: 14px;
  color: ${s("text")};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;

  mark {
    background: ${(props) => props.theme.yellow}40;
    color: ${s("text")};
    border-radius: 2px;
    padding: 0 2px;
    font-weight: 600;
  }
`;

const ResultContext = styled(Flex)`
  gap: 4px;
  align-items: center;
  color: ${s("textTertiary")};
`;

const ResultContextText = styled.span`
  font-size: 11px;
  color: ${s("textTertiary")};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const ResultBadge = styled(Text)`
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 4px;
  background: ${s("backgroundSecondary")};
  text-transform: capitalize;
`;

const NoResults = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
`;

const ViewAllLink = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px 12px;
  border-top: 1px solid ${s("border")};
  cursor: var(--pointer);
  transition: all 100ms ease;

  &:hover {
    background: ${s("sidebarControlHoverBackground")};
  }
`;

const ShortcutHint = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 4px 8px 0;
  pointer-events: none;
`;

const LoadingWrapper = styled.div`
  padding: 8px 0;
`;

export default observer(SidebarSearch);
