import { ScrollView, View } from 'react-native'
import { BackButton } from '@/components/media/DetailLayout'
import { PageHeader, Screen } from '@/components/Screen'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Text } from '@/components/ui/text'
import licenses from '@/lib/openSourceLicenses.json'
import { Focusable, isTV, tvPageScrollProps } from '@/lib/tv'
import { t } from '@shared/i18n'

type TextId = keyof typeof licenses.texts

/**
 * The open source parts of the Apple TV player (AetherEngine and what it brings), with their notices and full
 * license texts, as their licenses require. Data: lib/openSourceLicenses.json, listed in THIRD-PARTY-NOTICES.md.
 * On TV the page scrolls by focus, so every paragraph of a text can take it.
 */
export default function Licenses() {
  return (
    <Screen>
      {!isTV && <View className="h-12" />}
      <ScrollView contentContainerClassName={isTV ? 'px-12 pb-16' : 'px-4 pb-10'} {...tvPageScrollProps}>
        <View className="mx-auto w-full max-w-2xl gap-4">
          <PageHeader title={t('Open-Source-Lizenzen')} />
          {licenses.components.map((component) => (
            <Card key={component.name}>
              <CardTitle>{[component.name, component.version].filter(Boolean).join(' ')}</CardTitle>
              <CardDescription>{component.license}</CardDescription>
              {!!component.notice && <Text className="text-sm">{component.notice}</Text>}
              <Text selectable className="text-sm text-muted-foreground">
                {component.source}
              </Text>
              {component.texts.map((id) => (
                <LicenseText key={id} id={id as TextId} />
              ))}
            </Card>
          ))}
        </View>
      </ScrollView>
      <BackButton />
    </Screen>
  )
}

function LicenseText({ id }: { id: TextId }) {
  const paragraphs = licenses.texts[id].split(/\n\s*\n/)
  return (
    <View className="gap-2">
      {paragraphs.map((paragraph, index) => (
        <Focusable key={index} focusStyle="none" accessibilityRole="text" className="rounded-md px-2 py-1">
          <Text className="font-mono text-xs text-muted-foreground">{paragraph}</Text>
        </Focusable>
      ))}
    </View>
  )
}
