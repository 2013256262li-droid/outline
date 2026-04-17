import {
  ClockIcon,
  DocumentIcon,
  StarredIcon,
  DraftsIcon,
} from "outline-icons";
import { observer } from "mobx-react";
import { useMemo, useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import styled from "styled-components";
import { useHistory } from "react-router-dom";
import Icon from "@shared/components/Icon";
import { s } from "@shared/styles";
import Flex from "~/components/Flex";
import useStores from "~/hooks/useStores";
import usePolicy from "~/hooks/usePolicy";
import useCurrentTeam from "~/hooks/useCurrentTeam";
import { documentPath, draftsPath } from "~/utils/routeHelpers";
import DelayedMount from "~/components/DelayedMount";
import PlaceholderText from "~/components/PlaceholderText";
import Text from "@shared/components/Text";
import SidebarLink from "./SidebarLink";
import Header from "./Header";

const MAX_ITEMS = 5;

type SectionState = "loading" | "empty" | "hasItems";

function QuickAccess() {
  const { t } = useTranslation();
  const { documents, stars } = useStores();
  const history = useHistory();
  const team = useCurrentTeam();
  const can = usePolicy(team);

  const [isLoadingRecent, setIsLoadingRecent] = useState(false);
  const [hasAttemptedFetch, setHasAttemptedFetch] = useState(false);

  const recentDocuments = useMemo(() => {
    return documents.recentlyViewed.slice(0, MAX_ITEMS);
  }, [documents.recentlyViewed]);

  const starredItems = useMemo(() => {
    return stars.orderedData.slice(0, MAX_ITEMS);
  }, [stars.orderedData]);

  const draftDocuments = useMemo(() => {
    return documents.drafts().slice(0, MAX_ITEMS);
  }, [documents]);

  const recentState: SectionState = useMemo(() => {
    if (isLoadingRecent) {
      return "loading";
    }
    if (!hasAttemptedFetch) {
      return "loading";
    }
    return recentDocuments.length > 0 ? "hasItems" : "empty";
  }, [isLoadingRecent, hasAttemptedFetch, recentDocuments.length]);

  const starredState: SectionState = useMemo(() => {
    if (stars.isFetching) {
      return "loading";
    }
    return starredItems.length > 0 ? "hasItems" : "empty";
  }, [stars.isFetching, starredItems.length]);

  const draftsState: SectionState = useMemo(() => {
    return draftDocuments.length > 0 ? "hasItems" : "empty";
  }, [draftDocuments.length]);

  useEffect(() => {
    if (!hasAttemptedFetch) {
      setIsLoadingRecent(true);
      setHasAttemptedFetch(true);

      documents
        .fetchRecentlyViewed({ limit: MAX_ITEMS })
        .then(() => {
          setIsLoadingRecent(false);
        })
        .catch(() => {
          setIsLoadingRecent(false);
        });
    }
  }, [hasAttemptedFetch, documents]);

  const handleViewAllDrafts = useCallback(() => {
    history.push(draftsPath());
  }, [history]);

  const getCountBadge = (count: number, state: SectionState) => {
    if (state !== "hasItems") {
      return null;
    }

    return (
      <Badge type="tertiary" size="xsmall">
        {count > MAX_ITEMS ? `${MAX_ITEMS}+` : count}
      </Badge>
    );
  };

  return (
    <Container column>
      <Section>
        <Header
          id="quickaccess-recent"
          title={
            <HeaderContent align="center">
              <ClockIcon size={14} />
              <HeaderTitle>{t("Recent")}</HeaderTitle>
              {getCountBadge(recentDocuments.length, recentState)}
            </HeaderContent>
          }
        >
          {recentState === "loading" ? (
            <LoadingPlaceholder />
          ) : recentState === "hasItems" ? (
            recentDocuments.map((document) => (
              <QuickAccessLink
                key={document.id}
                icon={
                  document.icon ? (
                    <Icon
                      value={document.icon}
                      initial={document.initial}
                      color={document.color ?? undefined}
                    />
                  ) : (
                    <DocumentIcon outline={document.isDraft} />
                  )
                }
                label={document.titleWithDefault}
                to={documentPath(document)}
                isDraft={document.isDraft}
              />
            ))
          ) : (
            <EmptyState label={t("No recent documents")} />
          )}
        </Header>
      </Section>

      <Section>
        <Header
          id="quickaccess-starred"
          title={
            <HeaderContent align="center">
              <StarredIcon size={14} />
              <HeaderTitle>{t("Starred")}</HeaderTitle>
              {getCountBadge(starredItems.length, starredState)}
            </HeaderContent>
          }
        >
          {starredState === "loading" ? (
            <LoadingPlaceholder />
          ) : starredState === "hasItems" ? (
            starredItems.map((star) => {
              const doc = documents.get(star.documentId ?? "");
              const icon = doc?.icon || star.icon;
              const color = doc?.color || star.color;
              const initial = doc?.initial;

              return (
                <QuickAccessLink
                  key={star.id}
                  icon={
                    icon ? (
                      <Icon value={icon} initial={initial} color={color} />
                    ) : (
                      <DocumentIcon />
                    )
                  }
                  label={doc?.titleWithDefault || star.title || t("Untitled")}
                  to={doc ? documentPath(doc) : undefined}
                  onClick={
                    !doc
                      ? () => {
                          if (star.documentId) {
                            void documents.fetch(star.documentId);
                          }
                        }
                      : undefined
                  }
                />
              );
            })
          ) : (
            <EmptyState label={t("No starred documents")} />
          )}
        </Header>
      </Section>

      {can.createDocument && (
        <Section>
          <Header
            id="quickaccess-drafts"
            title={
              <HeaderContent align="center">
                <DraftsIcon size={14} />
                <HeaderTitle>{t("Drafts")}</HeaderTitle>
                {documents.totalDrafts > 0 && (
                  <Badge type="tertiary" size="xsmall">
                    {documents.totalDrafts > 25 ? "25+" : documents.totalDrafts}
                  </Badge>
                )}
              </HeaderContent>
            }
          >
            {draftsState === "hasItems" ? (
              <>
                {draftDocuments.map((document) => (
                  <QuickAccessLink
                    key={document.id}
                    icon={
                      document.icon ? (
                        <Icon
                          value={document.icon}
                          initial={document.initial}
                          color={document.color ?? undefined}
                        />
                      ) : (
                        <DocumentIcon outline />
                      )
                    }
                    label={document.titleWithDefault}
                    to={documentPath(document)}
                    isDraft
                  />
                ))}
                {documents.totalDrafts > MAX_ITEMS && (
                  <SidebarLink
                    onClick={handleViewAllDrafts}
                    label={`${t("View all")}…`}
                    depth={0}
                  />
                )}
              </>
            ) : (
              <EmptyState label={t("No drafts")} />
            )}
          </Header>
        </Section>
      )}
    </Container>
  );
}

function QuickAccessLink({
  icon,
  label,
  to,
  onClick,
  isDraft,
}: {
  icon: React.ReactNode;
  label: string;
  to?: string | undefined;
  onClick?: () => void;
  isDraft?: boolean;
}) {
  return (
    <SidebarLink
      icon={icon}
      label={label}
      to={to}
      onClick={onClick}
      depth={0}
      exact={false}
      isDraft={isDraft}
      ellipsis
    />
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <EmptyStateWrapper>
      <Text type="tertiary" size="small" italic>
        {label}
      </Text>
    </EmptyStateWrapper>
  );
}

function LoadingPlaceholder() {
  return (
    <DelayedMount>
      <LoadingWrapper>
        <PlaceholderText style={{ marginLeft: 12, width: "70%" }} />
        <PlaceholderText delay={0.1} style={{ marginLeft: 12, width: "60%" }} />
      </LoadingWrapper>
    </DelayedMount>
  );
}

const Container = styled(Flex)`
  gap: 4px;
`;

const Section = styled.div`
  & + & {
    margin-top: 4px;
  }
`;

const HeaderContent = styled(Flex)`
  gap: 6px;
  align-items: center;
`;

const HeaderTitle = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: ${s("sidebarText")};
  line-height: 1.2;
`;

const Badge = styled(Text)`
  margin-left: 4px;
  padding: 0 6px;
  border-radius: 8px;
  background: ${s("sidebarControlHoverBackground")};
  line-height: 16px;
  min-width: fit-content;
`;

const EmptyStateWrapper = styled.div`
  padding: 8px 16px 8px 12px;
  opacity: 0.6;
`;

const LoadingWrapper = styled.div`
  padding: 4px 0;
`;

export default observer(QuickAccess);
